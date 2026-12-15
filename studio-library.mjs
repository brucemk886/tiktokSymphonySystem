// Adapted from TiktokSymphony 03b9337, limited to this panel’s generation flows.
export const ENDPOINTS={"getAdvertiserList":"/CreativeOne/Client/ClientGetAdvertiserList","getHistoryTasks":"/creative_bff_i18n/api/cue/history/tasks","getMyLibraryPopulated":"/creative_bff_i18n/api/cue/get_my_library_populated","getUploadToken":"/creative_bff_i18n/api/cue/upload/token","saveToMyLibrary":"/creative_bff_i18n/api/cue/save_to_my_library"}
export const IMAGE_SOURCES = Object.freeze({
  GENERATIONS: "generations",
  UPLOADS: "uploads",
  ADS_MANAGER: "ads_manager",
  ALL: "all",
});

const VALID_IMAGE_SOURCES = new Set(Object.values(IMAGE_SOURCES));
const TIKTOK_LIBRARY_HEADERS = Object.freeze({
  "Agw-Js-Conv": "str",
  "x-creative-source": "cue/i2v",
});
const TTAM_MATERIAL_LIST_ENDPOINT =
  "/creative_bff_i18n/api/cue/ttam_material_list";

function normalizeLimit(value, fallback = 200) {
  const number = Number(value);
  return Number.isFinite(number)
    ? Math.max(1, Math.min(1000, Math.floor(number)))
    : fallback;
}

export function normalizeImageSource(value, fallback = IMAGE_SOURCES.GENERATIONS) {
  const source = String(value || "").trim().toLowerCase();
  return VALID_IMAGE_SOURCES.has(source) ? source : fallback;
}

function normalizeImageUrl(value) {
  return typeof value === "string"
    ? value.replace(/\.image(?=($|[?#]))/, ".webp")
    : "";
}

export function getImageAssetUrl(asset) {
  return normalizeImageUrl(
    asset?.imageUrl ||
      asset?.data?.imageUrl ||
      asset?.previewUrl ||
      asset?.content ||
      asset?.imageSrcSet?.webp ||
      asset?.imageSrcSet?.avif ||
      asset?.imageSrcSet?.origin ||
      asset?.coverImage ||
      asset?.previewLink ||
      "",
  );
}

function newestFirst(left, right) {
  return Number(right?.createdAt || 0) - Number(left?.createdAt || 0);
}

function toEpochSeconds(value) {
  if (value === undefined || value === null || value === "") return "";
  const numeric = Number(value);
  if (Number.isFinite(numeric)) {
    return String(Math.floor(numeric > 1e12 ? numeric / 1000 : numeric));
  }
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? String(Math.floor(timestamp / 1000)) : "";
}

function normalizeUploadAsset(asset) {
  const imageUrl = getImageAssetUrl(asset);
  return {
    assetId: String(asset?.assetId || ""),
    assetType: 0,
    status: asset?.status || "ready",
    createdAt: String(asset?.createdAt || ""),
    conversationID: "",
    source: IMAGE_SOURCES.UPLOADS,
    previewUrl:
      normalizeImageUrl(asset?.imageSrcSet?.webp) ||
      normalizeImageUrl(asset?.imageSrcSet?.avif) ||
      imageUrl,
    imageUrl,
    name: asset?.fileName || asset?.assetName || asset?.name || "",
    fileName: asset?.fileName || asset?.assetName || asset?.name || "",
    raw: asset,
  };
}

function normalizeGenerationAsset(asset) {
  const imageUrl =
    normalizeImageUrl(asset?.imageSrcSet?.webp) ||
    normalizeImageUrl(asset?.imageSrcSet?.origin) ||
    normalizeImageUrl(asset?.coverImage) ||
    normalizeImageUrl(asset?.previewLink);
  return {
    assetId: String(asset?.id || asset?.draftId || ""),
    assetType: 0,
    status:
      Number(asset?.draftTaskStatus) === 0 || asset?.status === "created"
        ? "ready"
        : asset?.status || "ready",
    createdAt: String(asset?.createdAt || ""),
    conversationID: "",
    source: IMAGE_SOURCES.GENERATIONS,
    previewUrl:
      normalizeImageUrl(asset?.imageSrcSet?.webp) ||
      normalizeImageUrl(asset?.coverImage) ||
      imageUrl,
    imageUrl,
    name: asset?.name || "Generated image",
    fileName: asset?.name || "Generated image",
    raw: asset,
  };
}

export async function getUploadImageAssets(
  client,
  { limit = 200, offset = 0 } = {},
) {
  const pageLimit = normalizeLimit(limit);
  const result = await client.get(ENDPOINTS.getMyLibraryPopulated, {
    params: { limit: pageLimit, offset: Number(offset) || 0 },
  });
  const rawAssets = result?.data?.assets || result?.assets || [];
  const assets = rawAssets
    .filter((asset) => asset?.assetType === "image")
    .map(normalizeUploadAsset)
    .filter((asset) => asset.assetId && asset.imageUrl)
    .sort(newestFirst);
  return { result, assets };
}
export async function getGenerationImageAssets(
  client,
  { limit = 200, offset = 0 } = {},
) {
  const pageLimit = normalizeLimit(limit);
  const result = await client.post(
    ENDPOINTS.getHistoryTasks,
    {
      pageOffset: Number(offset) || 0,
      pageLimit,
      edited: false,
      sorted: 2,
      mini_app_type: [11],
    },
    { headers: TIKTOK_LIBRARY_HEADERS },
  );
  const rawAssets =
    result?.data?.draft_infos || result?.draft_infos || [];
  const assets = rawAssets
    .filter(
      (asset) =>
        Number(asset?.draftType) === 2 ||
        asset?.miniAppType === "I2I_IMAGE",
    )
    .map(normalizeGenerationAsset)
    .filter((asset) => asset.assetId && asset.imageUrl)
    .sort(newestFirst);
  return { result, assets };
}

async function getAdvertisers(client) {
  const result = await client.get(ENDPOINTS.getAdvertiserList, {
    headers: TIKTOK_LIBRARY_HEADERS,
  });
  const advertisers =
    result?.data?.advertiserList || result?.advertiserList || [];
  return {
    result,
    advertisers: advertisers
      .map((advertiser) => ({
        id: String(advertiser?.id || ""),
        name: advertiser?.name || String(advertiser?.id || ""),
      }))
      .filter((advertiser) => advertiser.id),
  };
}

export async function libraryPage(client,source,video,page=1,advertiserIndex=0){
 const limit=100,offset=(page-1)*limit
 let data,raw,advertiser,another=false
 if(source==='ads_manager'){
   const {advertisers}=await getAdvertisers(client)
   advertiser=advertisers[advertiserIndex]
   if(!advertiser)return {items:[]}
   another=advertiserIndex+1<advertisers.length
   let response
   try{
     response=await client.post(TTAM_MATERIAL_LIST_ENDPOINT,{page,page_size:limit,advId:advertiser.id,type:video?'video':'image'},{headers:TIKTOK_LIBRARY_HEADERS})
   }catch{
     return {items:[],warning:'部分广告户读取失败',next:another?{page:1,advertiserIndex:advertiserIndex+1}:null}
   }
   data=response.data||response
   raw=(video?data.videos:data.images)||[]
 }else if(source==='uploads'){
   const response=await client.get(ENDPOINTS.getMyLibraryPopulated,{params:{limit,offset}})
   data=response.data||response
   raw=data.assets||[]
 }else{
   const response=await client.post(ENDPOINTS.getHistoryTasks,{pageOffset:offset,pageLimit:limit,edited:false,sorted:2},{headers:TIKTOK_LIBRARY_HEADERS})
   data=response.data||response
   raw=data.draft_infos||data.draftInfos||[]
 }
 const items=[]
 for(const a of raw){
   if(source==='generations'&&Number(a.draftType)!==(video?1:2)&&!(a.miniAppType==='I2I_IMAGE'&&!video))continue
   if(source==='uploads'&&a.assetType!==(video?'video':'image'))continue
   const name=String(a.name||a.fileName||a.owners?.[0]?.file_name||a.assetName||a.material_id||a.id||a.assetId||(video?'视频':'图片'))
   if(video){
     const vid=a.vid||a.videoInfo?.vid||a.video_id||a.videoId||a.video_info?.vid
     const url=a.videoInfo?.playUrl||a.play_url||a.video_url||a.videoUrl||a.previewLink||a.previewUrl
     if(vid||url)items.push({name,vid:String(vid||''),url,cover:a.coverImage||a.videoInfo?.posterUrl||a.cover_url||a.image_urls?.[0]})
   }else{
     const urls=advertiser?a.image_urls||[]:[source==='uploads'?getImageAssetUrl(a):normalizeGenerationAsset(a).imageUrl]
     for(const url of urls)if(url)items.push({name,url:normalizeImageUrl(url)})
   }
 }
 const total=Number(data.total??data.total_count??data.page_info?.total_number)
 const more=raw.length>0&&(data.has_more??data.hasMore??(Number.isFinite(total)?offset+raw.length<total:raw.length>=limit))
 const next=more?{page:page+1,advertiserIndex}:another?{page:1,advertiserIndex:advertiserIndex+1}:null
 return {items,next}
}
