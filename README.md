# ChatGPT-URL-Extension

[![中文文档](https://img.shields.io/badge/README-%E4%B8%AD%E6%96%87-blue)](./readme_cn.md)

`ChatGPT-URL-Extension` is a browser extension focused on one thing:  
**use URL hash parameters so you can trigger different types of ChatGPT conversations directly from your browser address bar**.

For example, you can configure Chrome custom search with `https://chatgpt.com/#prompt=%s&autoSubmit=1&extendedthink=1` to quickly start an extended thinking chat.  
You can also configure another entry like `ChatGPT-Instant` with `think=0` to quickly start a lightweight instant chat.

## Scope

- Supported site: `https://chatgpt.com/*` (and legacy `https://chat.openai.com/*`)

## Core Capabilities

- Auto-fill prompt from URL hash
- Optional auto-submit (`autoSubmit`)
- Model intent control by hash (`think`, `extendedthink`)
- Optional model debug logs (`debugModel`)

## Hash Parameters

| Parameter | Values | Description |
|---|---|---|
| `prompt` | any string | Prompt text to fill into ChatGPT |
| `autoSubmit` | `1` / `true` | Auto-click send after fill/model setup |
| `think` | `1` / `true` / `0` / `false` | Thinking model preference flag |
| `extendedthink` | `1` / `true` / `0` / `false` | Extended thinking preference flag |
| `debugModel` | `1` / `true` | Print model workflow logs in console |

## Model Decision Rules

Current behavior:

1. `extendedthink=1` → force **Thinking + Extended**
2. else if `think=0` → force **Instant**
3. else if `think=1` → force **Thinking + Default**
4. else → keep current/default model

## Debug

Open ChatGPT page console and filter:

- `[ChatGPTToolkit][model]`
- `[ChatGPTToolkit][model][trace]` (when `debugModel=1`)

## Development

```bash
npm test
```

## Ref

Forked from [doggy8088/ChatGPTToolkit](https://github.com/doggy8088/ChatGPTToolkitExtension)
