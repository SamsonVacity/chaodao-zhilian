# 个人工作空间：归属与上线约束

## 归属规则

- 主后端只从已认证的 `request.user.id` 生成个人空间。用户名、角色、请求体中的用户字段均不是归属依据。管理员的个人空间也不例外。
- `personal` 仅所属账号可读写；`public` 仅由明确发布产生，在个人权限下只读；`unassigned` 或未知归属默认不可访问。公共模板不代表公共项目，复制模板不转移原作品的所有权。
- 短剧项目的权威数据仍在 sidecar 的文件系统。分集、版本、生成物、回收站、任务和通知必须继承已验证的所属空间；不允许仅凭项目名或分集号认领。没有归属的旧作品不能自动转给管理员或首个登录用户。

## 主后端和短剧服务之间的约定

`DramaService` 按请求取得认证后的账号。`X-CDZL-Owner` 是该账号 ID 的 UTF-8 字节经无填充 base64url 编码后的传输值，不是凭据。`X-CDZL-Service-Key` 必须由后端填充，sidecar 校验单个有效值后才绑定工作空间。代理不应转发浏览器提供的同名头。该通道仅用于受保护的私有网络或 TLS；不能向浏览器暴露服务密钥，也不能把这两个请求头写入日志。

两端必须通过部署系统注入同一个独立 `DRAMA_SERVICE_KEY`（32–256 个可打印非空格 ASCII 字符）。不得复用用户令牌或 JWT 密钥。缺少有效配置时主后端停止转发，sidecar 启动也要求有效配置。上线前必须核实健康检查、媒体代理、导出与所有非 JSON 路径的调用方式；未验证的调用方不可视为兼容。

`DRAMA_WORKSPACE_ROOT` 指向独立的持久卷目录，不能与旧项目或旧回收站重合或互相嵌套。账号目录名是账号 ID 的 UTF-8 字节的 SHA-256 小写十六进制摘要，仅作稳定目录名，不是访问凭证。目录结构：

```text
<workspace-root>/<account-key>/projects/<project-id>/
<workspace-root>/<account-key>/trash/
<video-prefix>/accounts/<account-key>/<episode>/
```

第三行是当前远程成片读取端的约定。生成端目录对齐、同一用户多个项目出现相同集号时的区分方式，都必须在上线前核实。不得为兼容旧文件而回退共享目录。

## 历史资源离线演练

`cdzl-backend/src/auth/legacy-ownership-plan.ts` 只生成内存变更计划，不是文件迁移器。输入为带稳定键的清单、逐条审核过的资源与所有者映射，以及有效用户 ID 集合。未审核项保留在 pending。先运行 `planOwnership`，再依次对副本运行 `simulateOwnership` 的 apply 和 rollback，比较完整清单。遇到重复键、无效所有者、已归属项目或过期快照立即停止。实际迁移前另需冻结写入、备份、校验文件清单与恢复演练；本阶段禁止操作真实作品。

## 隔离回归（从仓库根目录运行）

```powershell
Push-Location cdzl-backend
$env:TS_NODE_COMPILER_OPTIONS='{"module":"CommonJS","moduleResolution":"node","experimentalDecorators":true,"emitDecoratorMetadata":true}'
node -r ts-node/register/transpile-only --test workspace-scope.test.cjs workspace-boundaries.test.cjs legacy-ownership-plan.test.cjs drama-scope.test.cjs drama-scope-nest.test.cjs
node node_modules/typescript/bin/tsc --noEmit --incremental false --skipLibCheck -p tsconfig.build.json
Pop-Location
Push-Location cdzl-drama/sidecar
python -B -m unittest -q test_image_workspace test_extract_workspace test_remote_output_scope test_personal_media test_project_job_scope test_drama_owner_e2e test_workspace_jobs test_personal_scan test_personal_routes test_personal_http test_personal_projects test_workspace_http test_backend_workspace_contract test_workspace_scope
Pop-Location
```

这些测试使用合成用户、临时目录、回环 HTTP 服务和模拟模型响应。通过不等于生产验收。发布前还须验证相同项目 ID 的并发运行、查询、停止和清理互不影响，分集与版本恢复只操作本人目录，以及远程输出端与读取端使用同一命名规则。
