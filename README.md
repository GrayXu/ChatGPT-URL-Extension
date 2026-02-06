# ChatGPT Toolkit Extension

一个面向多家 AI 聊天网站的浏览器扩展，核心目标是：

- 通过 URL `hash` 自动填充 Prompt
- 按参数自动提交（`autoSubmit`）
- 在 ChatGPT 中可按参数强制模型偏好（`think` / `extendedthink`）

---

## 支持的网站

- `https://chatgpt.com/*`
- `https://chat.openai.com/*`
- `https://gemini.google.com/*`
- `https://claude.ai/*`
- `https://www.phind.com/*`
- `https://www.perplexity.ai/*`
- `https://groq.com/*`

---

## 主要能力

- URL 参数自动填充 Prompt
- 可选自动提交
- ChatGPT 模型偏好自动切换（Thinking / Extended / Instant）
- Gemini 支持 `tool=image` 与粘贴图片流程
- `Ctrl+Enter` 快捷提交（可在选项页开关）

---

## URL Hash 参数

示例形式：

```txt
#prompt=你好&autoSubmit=1
```

### 参数列表

| 参数 | 可选值 | 说明 |
|---|---|---|
| `prompt` | 任意文本（建议 URL 编码） | 自动填入的提示词 |
| `autoSubmit` | `1` / `true` | 自动提交 |
| `pasteImage` | `1` / `true` | 触发剪贴板图片粘贴流程 |
| `tool` | `image` | Gemini 场景下切换到图片工具 |
| `think` | `1` / `true` / `0` / `false` | ChatGPT 模型偏好参数 |
| `extendedthink` | `1` / `true` / `0` / `false` | ChatGPT 思考强度参数 |
| `debugModel` | `1` / `true` | 打开模型切换详细日志 |

---

## ChatGPT 模型决策规则（当前实现）

以下规则仅在 `chatgpt.com` / `chat.openai.com` 生效：

1. `extendedthink=1`：强制 `Thinking + Extended`
2. 否则若 `think=0`：强制 `Instant`
3. 否则若 `think=1`：强制 `Thinking + 默认思考`
4. 其余情况：不强制切模型（保持默认/最近模型）

补充说明：

- `extendedthink=1` 优先级最高，会覆盖 `think=0/1`
- 若模型菜单或思考强度菜单暂时不可用，会重试；重试失败后降级为继续 `autoSubmit`

### 参数组合效果矩阵

| `think` | `extendedthink` | 效果 |
|---|---|---|
| 未设置 | 未设置 | 不强制切模型（保持默认/最近模型） |
| `1/true` | 未设置 | 强制 `Thinking + 普通思考` |
| `0/false` | 未设置 | 强制 `Instant` |
| 未设置 | `1/true` | 强制 `Thinking + 发散性思考(Extended)` |
| 未设置 | `0/false` | 不强制切模型（默认） |
| `1/true` | `1/true` | `extendedthink` 优先：`Thinking + Extended` |
| `0/false` | `1/true` | `extendedthink` 优先：`Thinking + Extended` |
| `1/true` | `0/false` | 走 `think=1`：`Thinking + 普通思考` |
| `0/false` | `0/false` | 走 `think=0`：`Instant` |

---

## 快速示例

### 1) 普通自动提交

```txt
https://chatgpt.com/#prompt=%E4%BD%A0%E5%A5%BD&autoSubmit=1
```

### 2) 强制 Thinking（默认思考）

```txt
https://chatgpt.com/#prompt=%E8%AF%B7%E7%94%A8%E4%B8%80%E5%8F%A5%E8%AF%9D%E8%AF%B4%E6%98%8E%E4%BD%A0%E6%A8%A1%E5%9E%8B%E6%A8%A1%E5%BC%8F&autoSubmit=1&think=1
```

### 3) 强制 Thinking + Extended（发散性思考）

```txt
https://chatgpt.com/#prompt=%E8%AF%B7%E7%94%A8%E4%B8%80%E5%8F%A5%E8%AF%9D%E8%AF%B4%E6%98%8E%E4%BD%A0%E6%A8%A1%E5%9E%8B%E6%A8%A1%E5%BC%8F&autoSubmit=1&extendedthink=1
```

### 4) 强制 Instant + 开启调试日志

```txt
https://chatgpt.com/#prompt=%E4%BD%A0%E5%A5%BD&autoSubmit=1&think=0&debugModel=1
```

---

## 调试说明

当 `debugModel=1` 时，可在页面控制台查看：

- `[ChatGPTToolkit][model]`：关键流程日志
- `[ChatGPTToolkit][model][trace]`：详细候选项与菜单状态日志

建议打开 DevTools 后勾选 `Preserve log`，方便观察整个切换流程。

---

## 本地开发

```bash
npm test
```

当前测试覆盖 `scripts/content-utils.js` 的参数解析与决策逻辑。

---

## 目录概览

- `manifest.json`：扩展清单
- `scripts/content.js`：主内容脚本（站点自动化逻辑）
- `scripts/content-utils.js`：可单测的参数解析与工具函数
- `scripts/options.js` / `options.html`：选项页
- `tests/content-utils.test.js`：单元测试
