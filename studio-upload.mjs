import {Buffer} from 'node:buffer'
// Adapted from TiktokSymphony 03b9337, limited to this panel’s generation flows.
import crypto from 'node:crypto'
import path from 'node:path'
import {ENDPOINTS} from './studio-library.mjs'
const BASE_URL='https://ads.tiktok.com'
export function transport(request){
 async function send(endpoint,method,body,opts){
   const url=new URL(endpoint)
   if(url.protocol!=='https:'||url.username||url.password||url.port||!(/^[a-z0-9.-]+$/i.test(url.hostname)))throw Error('上传地址无效')
   if(opts.params)url.search=new URLSearchParams(opts.params)
   const response=await request(url,{method,headers:opts.headers,body,redirect:'error',signal:AbortSignal.timeout(opts.timeout)})
   if(!response.ok)throw Error('图片上传失败 HTTP '+response.status)
   if(Buffer.isBuffer(body)){
     await response.body?.cancel()
     return {data:{}}
   }
   return {data:await response.json()}
 }
 return {get:(url,opts)=>send(url,'GET',undefined,opts),post:(url,body,opts)=>send(url,'POST',body,opts)}
}
const IMAGE_SERVICE_ID = "n2703mo9gi";
const IMAGE_REGION = "ap-singapore-1";
const IMAGE_UPLOAD_PROXY =
  `${BASE_URL}/creative/creativestudio/upload-proxy`;
const IMAGE_CDN_HOST = "https://p19-creative-tool-sg.ibyteimg.com";
const IMAGE_TEMPLATE = "~tplv-n2703mo9gi-webp:1280:1280.image";
const CREATIVE_STUDIO_HEADERS = Object.freeze({
  "Agw-Js-Conv": "str",
  "x-creative-source": "cue/i2v",
});

function encodeRfc3986(value) {
  return encodeURIComponent(String(value)).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function sha256Hex(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function hmac(key, value) {
  return crypto.createHmac("sha256", key).update(value).digest();
}

function canonicalizeQuery(params) {
  return Object.keys(params)
    .sort()
    .map((key) => `${encodeRfc3986(key)}=${encodeRfc3986(params[key])}`)
    .join("&");
}

function createImageXSignature({
  method,
  url,
  params,
  body = "",
  credentials,
}) {
  const now = new Date();
  const amzDate = now
    .toISOString()
    .replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const parsedUrl = new URL(url);
  const canonicalHeadersMap = {
    host: parsedUrl.host,
    "x-amz-date": amzDate,
    "x-amz-security-token": credentials.SessionToken,
  };
  const signedHeaders = Object.keys(canonicalHeadersMap).sort().join(";");
  const canonicalHeaders = Object.keys(canonicalHeadersMap)
    .sort()
    .map(
      (key) =>
        `${key}:${String(canonicalHeadersMap[key]).trim()}\n`,
    )
    .join("");
  const service = "imagex";
  const scope = `${date}/${IMAGE_REGION}/${service}/aws4_request`;
  const canonicalRequest = [
    method.toUpperCase(),
    parsedUrl.pathname,
    canonicalizeQuery(params),
    canonicalHeaders,
    signedHeaders,
    sha256Hex(body),
  ].join("\n");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join("\n");
  const dateKey = hmac(
    `AWS4${credentials.SecretAccessKey}`,
    date,
  );
  const regionKey = hmac(dateKey, IMAGE_REGION);
  const serviceKey = hmac(regionKey, service);
  const signingKey = hmac(serviceKey, "aws4_request");
  const signature = crypto
    .createHmac("sha256", signingKey)
    .update(stringToSign)
    .digest("hex");

  return {
    "X-Amz-Date": amzDate,
    "X-Amz-Security-Token": credentials.SessionToken,
    Authorization:
      `AWS4-HMAC-SHA256 Credential=${credentials.AccessKeyId}/${scope}, ` +
      `SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

function getRawRequestHeaders(client,signedHeaders){
 return {...client.uploadHeaders,...signedHeaders}
}

function normalizeCredentials(response) {
  const credentials = response?.data || response || {};
  if (
    !credentials.AccessKeyId ||
    !credentials.SecretAccessKey ||
    !credentials.SessionToken
  ) {
    throw new Error("TikTok 未返回完整的 ImageX 临时上传凭证");
  }
  return credentials;
}

function assertImageXResponse(response, action) {
  const error = response?.ResponseMetadata?.Error;
  if (error) {
    throw new Error(
      `${action}失败: ${error.Message || error.Code || error.CodeN || "未知错误"}`,
    );
  }
}

function encodeStoreUri(storeUri) {
  return String(storeUri)
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
}

function getFileExtension(filename, contentType) {
  const extension = path.extname(String(filename || "")).toLowerCase();
  if (extension && extension.length <= 9) return extension;
  if (contentType === "image/png") return ".png";
  if (contentType === "image/webp") return ".webp";
  if (contentType === "image/gif") return ".gif";
  return ".jpg";
}

function buildImageCdnUrl(storeUri) {
  return `${IMAGE_CDN_HOST}/${storeUri}${IMAGE_TEMPLATE}`;
}

function getLibraryAssets(response) {
  const assets = response?.data?.assets || response?.assets || [];
  return Array.isArray(assets) ? assets : [];
}

function getLibraryAssetUrl(asset) {
  return String(
    asset?.data?.imageUrl ||
      asset?.content ||
      asset?.imageSrcSet?.webp ||
      "",
  ).trim();
}

function getLibraryAssetPreviewUrl(asset) {
  return String(
    asset?.previewUrl ||
      asset?.previewLink ||
      asset?.imageSrcSet?.webp ||
      asset?.imageSrcSet?.origin ||
      asset?.data?.previewUrl ||
      asset?.data?.imageSrcSet?.webp ||
      "",
  ).trim();
}

// A save response may contain older library entries in arbitrary order.
export function matchUploadedAsset(assets, imageUrl, filename) {
  return assets.find(item => getLibraryAssetUrl(item) === imageUrl) ||
    assets.find(item => filename && [item?.fileName, item?.assetName, item?.name, item?.data?.fileName].includes(filename)) ||
    null;
}

// One shared page fetch per submission, even when several references expire.
export function libraryLookup(client){
 const pages=new Map()
 return async ({assetId,filename})=>{
   if(!assetId&&!filename)return
   for(let offset=0;offset<1000;offset+=200){
     if(!pages.has(offset))pages.set(offset,client.get(ENDPOINTS.getMyLibraryPopulated,{params:{limit:200,offset}}).then(getLibraryAssets))
     const rows=await pages.get(offset)
     const asset=rows.find(a=>assetId?String(a.assetId||'')===assetId:[a.fileName,a.assetName,a.name,a.data?.fileName].includes(filename))
     if(asset)return {url:getLibraryAssetPreviewUrl(asset)||getLibraryAssetUrl(asset),assetId:String(asset.assetId||''),filename}
     if(rows.length<200)return
   }
 }
}
async function findUploadedLibraryAsset(client, { filename, imageUrl, attempts = 6 }) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const response = await client.get(ENDPOINTS.getMyLibraryPopulated, {
      params: { limit: 200, offset: 0 },
    });
    const asset = matchUploadedAsset(getLibraryAssets(response), imageUrl, filename);
    if (asset) return asset;
    if (attempt < attempts - 1) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  return null;
}

async function getImageXCredentials(client) {
  const response = await client.post(
    ENDPOINTS.getUploadToken,
    {},
    { headers: CREATIVE_STUDIO_HEADERS },
  );
  return normalizeCredentials(response);
}

async function applyImageUpload(client, credentials, extension) {
  const params = {
    Action: "ApplyImageUpload",
    Version: "2018-08-01",
    ServiceId: IMAGE_SERVICE_ID,
    UploadNum: 1,
    FileExtension: extension,
    s: Math.random().toString(36).slice(2),
    device_platform: "web",
  };
  const signedHeaders = createImageXSignature({
    method: "GET",
    url: IMAGE_UPLOAD_PROXY,
    params,
    credentials,
  });
  const response = await client.transport.get(IMAGE_UPLOAD_PROXY, {
    params,
    headers: getRawRequestHeaders(client, signedHeaders),
    timeout: 30000,
  });
  assertImageXResponse(response.data, "申请图片上传地址");
  const address = response.data?.Result?.UploadAddress;
  const storeInfo = address?.StoreInfos?.[0];
  const uploadHost = address?.UploadHosts?.[0];
  if (!address?.SessionKey || !storeInfo?.StoreUri || !storeInfo?.Auth) {
    throw new Error("TikTok ImageX 未返回可用的图片上传地址");
  }
  return {
    sessionKey: address.SessionKey,
    storeInfo,
    uploadHost,
  };
}

async function uploadImageBytes(client,{
  buffer,
  contentType,
  uploadHost,
  storeInfo,
}) {
  await client.transport.post(
    `https://${uploadHost}/${encodeStoreUri(storeInfo.StoreUri)}`,
    buffer,
    {
      headers: {
        Authorization: storeInfo.Auth,
        "Content-CRC32": "Ignore",
        "Specified-Content-Type": contentType,
        "Content-Type": "application/octet-stream",
      },
      timeout: 60000,
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
    },
  );
}

async function commitImageUpload(
  client,
  credentials,
  sessionKey,
  storeUri,
) {
  const params = {
    Action: "CommitImageUpload",
    Version: "2018-08-01",
    ServiceId: IMAGE_SERVICE_ID,
    s: Math.random().toString(36).slice(2),
    device_platform: "web",
  };
  const body = JSON.stringify({
    SessionKey: sessionKey,
    SuccessOids: [storeUri],
  });
  const signedHeaders = createImageXSignature({
    method: "POST",
    url: IMAGE_UPLOAD_PROXY,
    params,
    body,
    credentials,
  });
  const response = await client.transport.post(IMAGE_UPLOAD_PROXY, body, {
    params,
    headers: {
      ...getRawRequestHeaders(client, signedHeaders),
      "Content-Type": "application/json",
    },
    timeout: 30000,
  });
  assertImageXResponse(response.data, "提交图片上传");
  const commitResult = response.data?.Result?.Results?.find(
    (item) => String(item?.Uri) === String(storeUri),
  );
  if (Number(commitResult?.UriStatus) !== 2000) {
    throw new Error(
      `TikTok ImageX 图片提交失败，状态 ${commitResult?.UriStatus ?? "未知"}`,
    );
  }
}

async function saveImageToLibrary(client, imageUrl, filename) {
  const response = await client.post(
    ENDPOINTS.saveToMyLibrary,
    {
      assets: [
        {
          assetType: "image",
          content: imageUrl,
          fileName: filename,
        },
      ],
    },
    { headers: CREATIVE_STUDIO_HEADERS },
  );
  return matchUploadedAsset(getLibraryAssets(response), imageUrl, filename);
}

export async function uploadImageToCreativeStudio(client, {
  buffer,
  filename = "upload.jpg",
  contentType = "image/jpeg",
}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("待上传的产品图片为空");
  }

  const credentials = await getImageXCredentials(client);
  const upload = await applyImageUpload(
    client,
    credentials,
    getFileExtension(filename, contentType),
  );
  await uploadImageBytes(client,{
    buffer,
    contentType,
    uploadHost: upload.uploadHost,
    storeInfo: upload.storeInfo,
  });
  await commitImageUpload(
    client,
    credentials,
    upload.sessionKey,
    upload.storeInfo.StoreUri,
  );

  const uploadedImageUrl = buildImageCdnUrl(
    upload.storeInfo.StoreUri,
  );
  let asset = await saveImageToLibrary(
    client,
    uploadedImageUrl,
    filename,
  );
  if (!asset || !getLibraryAssetPreviewUrl(asset)) {
    asset =
      (await findUploadedLibraryAsset(client, {
        filename,
        imageUrl: uploadedImageUrl,
      })) || asset;
  }
  const libraryImageUrl = getLibraryAssetUrl(asset);
  const previewUrl = getLibraryAssetPreviewUrl(asset);

  return {
    assetId: String(asset?.assetId || ""),
    imageUrl: previewUrl || libraryImageUrl || uploadedImageUrl,
    previewUrl,
    libraryImageUrl,
    uploadedImageUrl,
    storeUri: upload.storeInfo.StoreUri,
    deduplicated:
      Boolean(libraryImageUrl) && libraryImageUrl !== uploadedImageUrl,
  };
}
