# 受控工具通道

本页只适用于受控任务。一般作者从完整空白包的 `README.md` 和 `AGENTS.md` 开始，不需要设置本页的通道或挂载环境。这里的 `issued_digest` 对应受控包 `public.tsv` 的摘要。

用于隔离会话的工具层验证。需具备 Linux 或 WSL Ubuntu、bubblewrap、经核验的 Node 24 及 Chromium 运行时。环境组从 `workshop` 执行。先完成 [材料核验](ADMISSION.md)，由签发侧独立提供包清单摘要。

```bash
export WORKSHOP_KIT_HASH="$issued_digest"
bash tools/isolated-channel.sh "$runtime" "$kit" "$empty_author" "$new_audit"
```

- 运行时、只读包、作者空写区和新的审计目录互不包含，拒绝链接。环境组独占审计根并限制其他主体访问。检查全体挂载、网络、剪贴板、客户端和其他工具。仅工作区约定无法证明宿主隔离。
- 使用受控客户端连接 [启动器](isolated-channel.sh)。一次会话共用一个进程。每行一个 UTF-8 JSON，参数和范围见 [命令实现](author-channel.mjs)。`list` 列目录，`read` 取文本，`write` 只交指定 JSON，`image` 取获准的 PNG 或 WebP，`run` 执行允许的参数数组。禁用任意命令、预览、交互编辑、子进程输入和不受限的文件路径。结束时发送 `close` 并关闭输入，等待退出。
- 逐项核请求序号、输入摘要、起止时间、实际返回、错误和拒绝。图像要核对实际送达。真实越权、泄题、未授权介入立即停止。用 [检查器](verify-channel.mjs) 复查请求、回复、会话和清单。对照故障预先登记。
- 用 `bash experiments/channel-probe.sh "$runtime" "$new_probe_root"` 在单独写区演练。工具探针成功不代表会话独立、正式授权或真实作者完成交付。 [独立使用试验](../../qa/trials/README.md) 另行记录其实际隔离边界。
