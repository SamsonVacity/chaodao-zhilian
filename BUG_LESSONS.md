# BUG_LESSONS.md — 云织梦踩坑记录

## 第 1 条：任何新 Service 注入 ProjectAccessService 时必须检查 Module imports
**日期：** 2026-06-02
**根因：** ProjectAccessService 在 CommonModule 中注册为全局模块，但新增的 module（chapters、agents 等）未 import CommonModule，导致 NestJS DI 容器无法解析依赖。
**症状：** 启动时报 `Nest can't resolve dependencies of the XxxService`。
**原则：** 每新增一个 module，检查它或它的父 module 是否 imports 了 CommonModule。

---

## 第 2 条：构造函数参数不能重复声明
**日期：** 2026-06-02
**根因：** OutlinesService 的 constructor 中 `projectAccess: ProjectAccessService` 出现了两次（一次手动添加，一次由编辑器自动补全残留）。
**症状：** TypeScript 编译报 `Duplicate identifier` 错误。
**原则：** 改 constructor 时完整通读参数列表，确认没有同名参数。

---

## 第 3 条：GitHub API 创建 tree 时 base_tree 指向的 commit 必须包含完整文件集
**日期：** 2026-06-03
**根因：** 通过 GitHub API 推送文件时使用 `POST /git/trees { base_tree, tree: [新增blobs] }`，期望 base_tree 保留全部原有文件。但如果 base_tree 指向的 commit 本身就是残缺的（之前某次推送也丢了文件），新增 blobs 叠加后仍然残缺。
**症状：** router/index.ts、stores/cloudweave.ts、InlineAiMenu.vue 等前端文件丢失，Vue 编译白屏。
**发现方式：** 用户报告"界面没了"。
**修复：** 
1. 用 `GET /git/trees/:sha?recursive=1` 检查当前 HEAD 的文件清单
2. 缺失文件需手动重建（从设计角度重新编写，因为旧 commit 中也无前端文件）
3. 重新推送补全
**原则：** 每次通过 API 推送后，跑一次 `GET /git/trees/dev/deepseek-main?recursive=1` 验证文件数量是否合理。

---

## 第 4 条：Docker 构建不从 GitHub 拉前端代码
**日期：** 2026-06-03
**发现：** 云织梦前端代码在 Docker 构建时从本地文件系统复制，而非从 GitHub 拉取。这意味着 GitHub 上的前端文件修改不会自动同步到运行的容器。
**影响：** 任何前端改动需要服务器上 `git pull + docker-compose build + up` 才能生效。
**原则：** 推送前端改动后，告知用户需要在服务器上重建容器。
