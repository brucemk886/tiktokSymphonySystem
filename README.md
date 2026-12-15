# 厦门云创 TK 自动化运营

面向桌面浏览器的运营面板，包含产品库、选题库、图片与视频生成、生成记录、GeeLark 发布和账号权限管理。

## 本地开发

使用 Windows 和 Node.js 22.16 或更高版本。本地凭据由 Windows DPAPI 加密。

```powershell
npm ci
node --test *.test.mjs
npm start
```

访问 http://127.0.0.1:3180。首次启动会在 `private/first-login.txt` 写入管理员初始密码。普通账号由管理员创建。

## Cloudflare 部署

线上版本通过 Cloudflare Workers 和 D1 运行，详见 [云端运维](cloud/README.md)。构建需自行配置 `private/cloud-target.json` 的 account、db、zone 字段。全新 D1 数据库使用 `cloud/schema.sql` 初始化。加密密钥、平台登录信息和生产数据不随源码分发。

云端单次生图和批量图文共用队列，每个已授权的 Symphony 账号最多同时处理 3 条任务。同一账号下所有用户共用名额。提交后立即尝试分配，定时任务每分钟检查成品并补位。账号余额、权限及上游处理能力会影响实际并发。每条任务使用独立画布，提交状态不明时只查结果，避免重复扣费。

Cloudflare 部署无需本地浏览器插件。本地服务器保留原有浏览器接单方式。平台接口和积分定价可能变化，更新前请核对平台设置。
