# Cloudflare 部署指南（Next.js + OpenNext + Workers + D1）

当前应用使用 `src/worker.js` 包装 OpenNext 生成的服务，前端资源位于
`.open-next/assets`，笔记 API 直接访问 D1。它不再依赖 Vercel KV 或 Redis。

完整的安装、本地 D1、预览上传、版本推广和回滚步骤以
[README.md](README.md#run-the-complete-application-locally) 为准。

部署前必须完成：

1. 使用 Node.js 22 LTS，运行 `npm ci`、类型检查、lint 和单元测试。
2. 从 `wrangler.toml.example` 创建私有配置，填入目标环境的 D1 ID，确认账号与 Worker。
3. 运行 `npm run cf:build`，再以 `npx wrangler dev --local` 验证完整应用。
4. 上传版本后，在浏览器验收预览；记录当前线上版本，再推广已验收的版本。
5. 在正式域名验收，并保留上一步记录的版本用于回滚。

GitHub Actions 只运行验证。旧自动部署工作流已退役，不会在推送时部署或迁移数据库。

Workers 预览 URL 不会自动隔离 D1。预览如绑定生产数据库，创建、保存、删除笔记
都会修改生产数据。编辑流程应在本地 D1 或独立测试数据库验收。
