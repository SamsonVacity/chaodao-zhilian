# BUG_LESSONS.md — 踩坑记录

> 所有 Agent 开发前必读。记录已发生的 bug 和教训，避免重蹈覆辙。

---

## 1. NestJS 模块注入遗漏（2026-06-02，deepseek）

**现象：** 云织梦后端启动报 `UnknownDependenciesException: Nest can't resolve dependencies of the AgentsService`

**原因：** 重构时给 Service 构造函数注入了 `ProjectAccessService`，但忘了在对应 Module 的 `imports` 里加 `CommonModule`。

**规则：**
- 给 Service 注入 `ProjectAccessService` → 对应 Module 必须 `imports: [..., CommonModule]`
- 给 Service 注入 `@InjectRepository(XxxEntity)` → 对应 Module 必须 `TypeOrmModule.forFeature([..., XxxEntity])`
- 改完后用 `npm run build` 验证编译通过再 push

---

## 2. 构造函数重复参数名（2026-06-02，deepseek）

**现象：** 容器启动报 `SyntaxError: Duplicate parameter name not allowed in this context`

**原因：** `OutlinesService` 构造函数写了两个 `private readonly projectAccess: ProjectAccessService`。

**规则：** 构造函数参数名不能重复，合并代码后检查一遍构造函数。

---

## 3. 装饰器导入遗漏（2026-06-02，deepseek）

**现象：** 云织梦后端启动报 `ReferenceError: CurrentUser is not defined`

**原因：** 新增 Controller 方法使用了 `@CurrentUser('id')` 装饰器，但忘了在文件顶部 import。

**规则：**
- 使用任何自定义装饰器（`@CurrentUser` 等）前，先检查是否已导入
- 新增 Controller 方法后，检查 import 区是否完整

---

*持续更新，踩一个坑记一个。*

## 3. chapters.module.ts 也需 CommonModule（2026-06-02，deepseek）

**现象：** chapters.service.ts 注入了 ProjectAccessService，但 module 忘了 import CommonModule。

**规则：** 任何注入 ProjectAccessService 的 service，其对应 module 都必须 import CommonModule。用全局 grep 检查引用，逐个确认 module。
