// Adapted from brucemk886/TiktokSymphony @ 03b9337. Pure task builders and response parsers.

export const SEEDANCE_MODEL_IDS = Object.freeze({
  R2V: "2000004",
  I2V: "4000005",
  T2V: "5000005",
  I2I_IMAGE: "gemini", // Symphony Nano Banana
});

// Seedance 2.0 当前使用 4-15 秒、步进 1 秒的时长滑块。
export const VIDEO_DURATIONS = Object.freeze({
  MIN: 4,
  MAX: 15,
  STEP: 1,
  DEFAULT: 5,
});



export const ENDPOINTS = {"t2v":{"createGenerationTask":"/creative_bff_i18n/api/cue/t2v/create_generate_task"},"i2v":{"createGenerationTask":"/creative_bff_i18n/api/cue/i2v/create_generate_task","generateImage":"/creative_bff_i18n/api/cue/i2v/gen_i2i_image"}}
const CUE_GENERATION_HEADERS = Object.freeze({
  "Agw-Js-Conv": "str",
  "x-creative-source": "cue/i2v",
});

function normalizeDuration(value) {
  const duration = Number(value);
  if (
    !Number.isInteger(duration) ||
    duration < VIDEO_DURATIONS.MIN ||
    duration > VIDEO_DURATIONS.MAX
  ) {
    throw new Error(
      `Seedance 2.0 duration must be an integer from ${VIDEO_DURATIONS.MIN} to ${VIDEO_DURATIONS.MAX} seconds`,
    );
  }
  return duration;
}

function normalizeImageReference(reference, index = 0) {
  const previewUrl =
    typeof reference === "string"
      ? reference.trim()
      : String(
          reference?.previewUrl ||
            reference?.imageUrl ||
            reference?.url ||
            "",
        ).trim();
  if (!previewUrl) return null;
  return {
    id: String(reference?.id || reference?.assetId || previewUrl),
    name: String(reference?.name || `reference-image-${index + 1}`),
    previewUrl,
    fileType: "image",
  };
}



export async function generateT2V(client, {
  prompt,
  model = SEEDANCE_MODEL_IDS.T2V,
  duration = VIDEO_DURATIONS.DEFAULT,
  useEnhancePrompt = false,
  useReferencePrompt = false,
}) {
  const normalizedDuration = normalizeDuration(duration);
  const payload = {
    prompt,
    gokuModel: model,
    model,
    duration: normalizedDuration,
    settings: JSON.stringify({
      aiModel: model,
      duration: normalizedDuration,
      prompt,
      useEnhancePrompt: Boolean(useEnhancePrompt),
      useReferencePrompt: Boolean(useReferencePrompt),
    }),
  };

  const result = await client.post(
    ENDPOINTS.t2v.createGenerationTask,
    payload,
    { headers: CUE_GENERATION_HEADERS },
  );
  const responseCode = Number(result?.code ?? result?.status_code ?? 0);
  if (Number.isFinite(responseCode) && responseCode !== 0) {
    const responseMessage = String(
      result?.message || result?.msg || result?.status_message || "未知业务错误",
    );
    const readableMessage =
      responseCode === 10001114
        ? "该 Seedance 账号今日生成额度已用完"
        : responseMessage;
    const error = new Error(
      `Seedance: ${readableMessage} (code ${responseCode})`,
    );
    error.code = responseCode;
    error.status = 400;
    error.responseData = result;
    throw error;
  }
  client.markUsed(1);
  return result;
}

export async function generateI2V(client, {
  prompt = "",
  images = [],
  model = SEEDANCE_MODEL_IDS.I2V,
  duration = VIDEO_DURATIONS.DEFAULT,
}) {
  const normalizedDuration = normalizeDuration(duration);
  const normalizedImages = (Array.isArray(images) ? images : [])
    .map(normalizeImageReference)
    .filter(Boolean);
  if (normalizedImages.length < 1 || normalizedImages.length > 2) {
    throw new Error("Image to video requires 1 or 2 reference images");
  }

  const imageUrls = normalizedImages.map((image) => image.previewUrl);
  const firstImageUrl = imageUrls[0];
  const settings = {
    rawImage: firstImageUrl,
    image: firstImageUrl,
    images: normalizedImages,
    aiModel: model,
    imageIndex: 0,
    animationType: "normal",
    duration: normalizedDuration,
    isBgGenerated: false,
    prompt,
  };
  const result = await client.post(
    ENDPOINTS.i2v.createGenerationTask,
    {
      image: firstImageUrl,
      images: imageUrls,
      prompt,
      duration: normalizedDuration,
      model,
      settings: JSON.stringify(settings),
    },
    { headers: CUE_GENERATION_HEADERS },
  );
  const responseCode = Number(result?.code ?? result?.status_code ?? 0);
  if (Number.isFinite(responseCode) && responseCode !== 0) {
    const responseMessage = String(
      result?.message || result?.msg || result?.status_message || "未知业务错误",
    );
    const readableMessage =
      responseCode === 10001114
        ? "该 Seedance 账号今日生成额度已用完"
        : responseMessage;
    const error = new Error(
      `Seedance I2V: ${readableMessage} (code ${responseCode})`,
    );
    error.code = responseCode;
    error.status = 400;
    error.responseData = result;
    throw error;
  }
  client.markUsed(1);
  return result;
}

export async function generateI2IImage(client, {
  prompt,
  images = [],
  model = SEEDANCE_MODEL_IDS.I2I_IMAGE,
  imageCount = 1,
}) {
  if (![1, 2, 3, 4].includes(imageCount)) throw new Error("出图张数须为 1–4 张");
  const normalizedImages = (Array.isArray(images) ? images : [])
    .map(normalizeImageReference)
    .filter(Boolean);
  if (normalizedImages.length > 4) {
    throw new Error("Nano Banana supports at most 4 reference images");
  }
  const imageUrls = normalizedImages.map((image) => image.previewUrl);
  return client.post(
    ENDPOINTS.i2v.generateImage,
    {
      images: imageUrls,
      prompt: String(prompt || "").trim(),
      model,
      requested_count: imageCount,
      img_num: imageCount,
      ratio: "9:16",
      settings: JSON.stringify({
        // Canvas history settings. The regular endpoint may ignore these.
        img_num: imageCount,
        mode: imageUrls.length ? "I2I" : "T2I",
        ratio: "9:16",
        target_ratio: "9:16",
        return_type: 1,
        images: normalizedImages,
        aiModel: model,
        prompt: String(prompt || "").trim(),
      }),
    },
    { headers: CUE_GENERATION_HEADERS },
  );
}
export const TASK_STATUS = {
  PENDING: "pending",       // 排队中
  PROCESSING: "processing", // 生成中
  COMPLETED: "completed",   // 已完成
  FAILED: "failed",         // 失败
  TIMEOUT: "timeout",       // 超时
};

export function parseTaskStatus(result, type) {
  // Symphony Agent 返回格式
  if (type === "symphony") {
    const status = result?.Status || result?.data?.Status;
    const isCompleted = result?.IsCompleted || result?.data?.IsCompleted;

    if (isCompleted || status === 2 || status === "completed") {
      return TASK_STATUS.COMPLETED;
    }
    if (status === 3 || status === "failed" || result?.ErrorCode) {
      return TASK_STATUS.FAILED;
    }
    return TASK_STATUS.PROCESSING;
  }

  // 通用返回格式
  const code =
    result?.code ??
    result?.Code ??
    result?.BaseResp?.StatusCode ??
    result?.data?.BaseResp?.StatusCode;
  const data = result?.data || result;
  const status =
    data?.status ??
    data?.Status ??
    data?.task_status ??
    data?.taskStatus ??
    data?.draft_task_status ??
    data?.draftTaskStatus;
  const draftInfos = data?.draft_infos || data?.draftInfos || [];
  const hasReadyDraft = Array.isArray(draftInfos) && draftInfos.some((draft) => {
    const draftStatus = draft?.draftTaskStatus ?? draft?.draft_task_status;
    const hasMedia =
      draft?.imageSrcSet?.webp ||
      draft?.image_src_set?.webp ||
      draft?.videoUrl ||
      draft?.video_url ||
      draft?.previewLink ||
      draft?.preview_link;
    return Number(draftStatus) === 0 && Boolean(hasMedia);
  });

  if (code === 0 || code === "0" || code === 200) {
    if (
      status === "completed" ||
      status === "success" ||
      status === "finished" ||
      status === 2 ||
      status === "done" ||
      hasReadyDraft
    ) {
      return TASK_STATUS.COMPLETED;
    }
    if (
      status === "failed" ||
      status === -1 ||
      status === 3 ||
      status === "error"
    ) {
      return TASK_STATUS.FAILED;
    }
  }

  // 检查是否有错误码
  if (code !== 0 && code !== "0" && code !== 200 && code !== undefined) {
    return TASK_STATUS.FAILED;
  }

  return TASK_STATUS.PROCESSING;
}

export function extractTaskId(result) {
  const draftInfo =
    result?.draft_infos?.[0] ||
    result?.data?.draft_infos?.[0] ||
    null;
  return (
    result?.task_id ||
    result?.taskId ||
    result?.TaskId ||
    result?.data?.task_id ||
    result?.data?.taskId ||
    result?.data?.TaskId ||
    result?.data?.task_id_str ||
    result?.task_id_str ||
    draftInfo?.task_id ||
    draftInfo?.taskId ||
    null
  );
}
ENDPOINTS.i2v.generateReferenceVideo="/creative_bff_i18n/api/cue/i2v/gen_r2v_video"
function normalizeVideoReference(reference, index = 0) {
  if (!reference || typeof reference === "string") {
    const value = String(reference || "").trim();
    const [vid = "", previewUrl = ""] = value.split("|").map((part) => part.trim());
    return vid
      ? {
          id: vid,
          name: `reference-video-${index + 1}`,
          vid,
          postUrl: "",
          previewUrl,
          fileType: "video",
        }
      : null;
  }
  const vid = String(
    reference.vid || reference.videoId || reference.video_id || "",
  ).trim();
  if (!vid) return null;
  return {
    id: String(reference.id || vid),
    name: String(reference.name || `reference-video-${index + 1}`),
    vid,
    postUrl: String(reference.postUrl || reference.coverUrl || ""),
    previewUrl: String(
      reference.previewUrl || reference.videoUrl || reference.url || "",
    ),
    fileType: "video",
  };
}
export async function generateR2V(client, {
  prompt,
  images = [],
  videos = [],
  model = SEEDANCE_MODEL_IDS.R2V,
  duration = VIDEO_DURATIONS.DEFAULT,
}) {
  const normalizedDuration = normalizeDuration(duration);
  const normalizedImages = (Array.isArray(images) ? images : [])
    .map(normalizeImageReference)
    .filter(Boolean);
  const normalizedVideos = (Array.isArray(videos) ? videos : [])
    .map(normalizeVideoReference)
    .filter(Boolean);
  if (normalizedImages.length > 9) {
    throw new Error("Reference to video supports at most 9 images");
  }
  if (normalizedVideos.length > 3) {
    throw new Error("Reference to video supports at most 3 videos");
  }
  if (
    (normalizedImages.length + normalizedVideos.length < 1 && !(model==='2000009' && prompt)) ||
    normalizedImages.length + normalizedVideos.length > 12
  ) {
    throw new Error("Reference to video requires 1-12 reference items");
  }

  const allReferences = [...normalizedImages, ...normalizedVideos];
  const settings = {
    images: allReferences,
    prompt: String(prompt || "").trim(),
    aiModel: model,
    duration: normalizedDuration,
  };
  const mentions = allReferences.map((reference) => ({
    type: reference.fileType === "video" ? 2 : 1,
    id:
      reference.fileType === "video"
        ? reference.vid
        : reference.previewUrl,
  }));
  const result = await client.post(
    ENDPOINTS.i2v.generateReferenceVideo,
    {
      image: "",
      images: normalizedImages.map((image) => image.previewUrl),
      prompt: settings.prompt,
      duration: normalizedDuration,
      model,
      settings: JSON.stringify(settings),
      mentions,
    },
    { headers: CUE_GENERATION_HEADERS },
  );
  client.markUsed(1);
  return result;
}

export function extractVideoAssets(result, type = "generate") {
  const assets = [];

  // Symphony Agent 返回格式
  if (type === "symphony") {
    const rawAssets = result?.Assets || result?.data?.Assets || [];
    if (Array.isArray(rawAssets)) {
      for (const a of rawAssets) {
        assets.push({
          videoUrl: a.VideoUrl || a.video_url || a.url || "",
          coverUrl: a.CoverUrl || a.cover_url || a.thumbnail || "",
          duration: a.Duration || a.duration || 0,
          width: a.Width || a.width || 0,
          height: a.Height || a.height || 0,
          format: a.Format || a.format || "mp4",
        });
      }
    }
    return assets.filter(a => a.videoUrl);
  }

  // 通用 / T2V / P2V 返回格式
  const data = result?.data || result;

  // 格式1: data.assets 数组
  const assetList = data?.assets || data?.Assets || data?.videos || data?.Videos || [];
  if (Array.isArray(assetList)) {
    for (const a of assetList) {
      if (typeof a === "string") {
        assets.push({ videoUrl: a, coverUrl: "", duration: 0, width: 0, height: 0, format: "mp4" });
      } else {
        assets.push({
          videoUrl: a.video_url || a.VideoUrl || a.url || a.Url || a.play_url || "",
          coverUrl: a.cover_url || a.CoverUrl || a.thumbnail_url || a.thumbnail || "",
          vid: String(a.vid || a.video_id || a.videoId || a.Vid || ""),
          postUrl: a.post_url || a.postUrl || a.cover_url || a.CoverUrl || "",
          duration: a.duration || a.Duration || 0,
          width: a.width || a.Width || 0,
          height: a.height || a.Height || 0,
          format: a.format || a.Format || "mp4",
        });
      }
    }
  }

  // 格式2: data.video_url 单个
  if (assets.length === 0 && (data?.video_url || data?.VideoUrl)) {
    assets.push({
      videoUrl: data.video_url || data.VideoUrl,
      coverUrl: data.cover_url || data.CoverUrl || "",
      duration: data.duration || 0,
      width: data.width || 0,
      height: data.height || 0,
      format: "mp4",
    });
  }

  // 格式3: data.video.url 嵌套
  if (assets.length === 0 && data?.video?.url) {
    assets.push({
      videoUrl: data.video.url,
      coverUrl: data.video.cover_url || data.video.cover || "",
      duration: data.video.duration || 0,
      width: data.video.width || 0,
      height: data.video.height || 0,
      format: "mp4",
    });
  }

  // 格式4: data.output.video_url
  if (assets.length === 0 && data?.output?.video_url) {
    assets.push({
      videoUrl: data.output.video_url,
      coverUrl: data.output.cover_url || "",
      duration: data.output.duration || 0,
      width: data.output.width || 0,
      height: data.output.height || 0,
      format: "mp4",
    });
  }

  // 格式4.5: Creative Studio Generations 中已完成的 I2V 草稿。
  if (
    assets.length === 0 &&
    data?.previewLink &&
    (Number(data?.draftType) === 1 || data?.miniAppType === "I2V")
  ) {
    assets.push({
      videoUrl: data.previewLink,
      coverUrl: data.coverImage || "",
      vid: String(data.vid || data.watermarkVid || ""),
      postUrl: data.coverImage || "",
      duration: data.duration || 0,
      width: data.width || 0,
      height: data.height || 0,
      format: "mp4",
    });
  }

  // 格式5: data.result.videos 数组
  if (assets.length === 0 && data?.result?.videos) {
    for (const v of data.result.videos) {
      assets.push({
        videoUrl: v.url || v.video_url || "",
        coverUrl: v.cover_url || v.thumbnail || "",
        vid: String(v.vid || v.video_id || v.videoId || ""),
        postUrl: v.post_url || v.postUrl || v.cover_url || "",
        duration: v.duration || 0,
        width: v.width || 0,
        height: v.height || 0,
        format: "mp4",
      });
    }
  }

  // 格式6: 新版 Seedance 响应中的深层 videoUrl/video_url。
  if (assets.length === 0) {
    const seen = new Set();
    const visit = (value, depth = 0) => {
      if (!value || depth > 8) return;
      if (Array.isArray(value)) {
        value.forEach((item) => visit(item, depth + 1));
        return;
      }
      if (typeof value !== "object") return;
      const videoUrl = String(
        value.videoUrl ||
          value.video_url ||
          value.playUrl ||
          value.play_url ||
          value.downloadUrl ||
          value.download_url ||
          "",
      ).trim();
      if (videoUrl && !seen.has(videoUrl)) {
        seen.add(videoUrl);
        assets.push({
          videoUrl,
          coverUrl:
            value.coverUrl ||
            value.cover_url ||
            value.thumbnailUrl ||
            value.thumbnail_url ||
            "",
          vid: String(value.vid || value.videoId || value.video_id || ""),
          postUrl:
            value.postUrl ||
            value.post_url ||
            value.coverUrl ||
            value.cover_url ||
            "",
          duration: value.duration || 0,
          width: value.width || 0,
          height: value.height || 0,
          format: value.format || "mp4",
        });
      }
      Object.values(value).forEach((item) => visit(item, depth + 1));
    };
    visit(data);
  }

  return assets.filter(a => a.videoUrl);
}
export function extractImageAssets(result) {
  const assets = [];
  const seen = new Set();
  const visit = (value, depth = 0) => {
    if (!value || depth > 8) return;
    if (Array.isArray(value)) {
      value.forEach((item) => visit(item, depth + 1));
      return;
    }
    if (typeof value !== "object") return;
    const imageUrl = String(
      value.imageUrl ||
        value.image_url ||
        value.imageSrcSet?.webp ||
        value.imageSrcSet?.origin ||
        value.image_src_set?.webp ||
        value.image_src_set?.origin ||
        value.previewLink ||
        value.preview_url ||
        value.coverImage ||
        "",
    ).trim();
    if (imageUrl && !seen.has(imageUrl)) {
      seen.add(imageUrl);
      assets.push({
        imageUrl,
        previewUrl:
          value.imageSrcSet?.webp ||
          value.image_src_set?.webp ||
          value.previewLink ||
          value.preview_url ||
          imageUrl,
        draftId: String(value.id || value.draftId || value.draft_id || ""),
      });
    }
    Object.values(value).forEach((item) => visit(item, depth + 1));
  };
  visit(result);
  return assets;
}
