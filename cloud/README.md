# videogrowai.com 部署

使用拥有 videogrowai.com 的 Wrangler 默认账号。部署前核对登录邮箱和目标账号。新站使用独立的 videogrow-studio Worker 和 videogrow-studio-production D1。根域和 www 使用 Worker 路由。保留同域名下原有的 videogrow-ai 服务及其存储，以便回退。

```powershell
npx.cmd wrangler whoami
node --test *.test.mjs
node cloud/build.mjs --videogrow --live
npx.cmd wrangler deploy --config wrangler.videogrow.jsonc --keep-vars
```

本机目标配置保存在 private/videogrow-target.json。仅在前一步成功时执行下一步。保留 STUDIO_KEY 和 KIE_API_KEY。不要向仓库提交生成的配置、数据库、密钥或授权信息。两个站点的数据库独立，迁移后的变更不会自动同步。日常发布无需重新导入数据。

以下旧站命令和维护脚本仅用于原域名，切换后请勿在新站使用。

# xmyctk.com 云端运维

在项目根目录运行。使用 Wrangler 的 xmyctk 配置，确认账号拥有 xmyctk.com。线上 Worker 名为 xmyctk，D1 名为 xmyctk-production。域名和 www 通过已开启代理的 DNS 记录与 Worker 路由访问。

```powershell
node --test server.test.mjs symphony.test.mjs
node cloud/build.mjs --live
npx.cmd wrangler deploy --profile xmyctk --keep-vars
```

以上各步成功后再执行下一步。正式部署始终使用 --live。保留 Worker 的 STUDIO_KEY 以及原 Windows 用户的 private/cloud-key.dpapi 和 private/cloud-target.json。不要将 private、.wrangler、登录配置或密钥提交到代码仓库。更换密钥前须迁移加密数据和登录验证信息。

cloud/migrate.mjs 用于首次从本地导入。上线后数据写入 D1，与本地 SQLite 独立。请勿在日常更新时重复导入。cloud/smoke.mjs 使用临时普通账号验证权限，完成后清理。维护脚本通过环境变量 WRANGLER_BIN 指定 Wrangler CLI 的 JS 文件。

云端直接上传 MP4 限 100 MB，也支持 HTTPS 视频链接。D1 保存生成任务和素材链接，未启用 R2。第三方链接可能过期，请及时下载成品。
