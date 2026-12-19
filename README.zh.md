# dsh-commit-craft 提交工匠

**从真实 diff 写出 Commit、CHANGELOG 和 PR 描述，只要 3 秒。**

改动写完了，还要写提交信息、更新日志、PR 说明？Commit Craft 直接读你的 `git diff --cached` 和 `git log`，三样一起写好。

- **零配置、零 API Key。** 纯离线，只依赖本机 `git`。
- **自动匹配仓库风格。** 从最近 50 条提交识别 `conventional` / `gitmoji` / `plain`。
- **默认只读。** 只输出候选信息，不加 `--yes` 绝不提交。
- **敏感文件保护。** 暂存的 `.env`、`.npmrc`、`*secret*` 只显示文件名，值隐藏。

## 安装

```bash
dsh plugin --profile web add dsh-commit-craft
```

## 提供的能力

| 工具 | 作用 |
| --- | --- |
| `commit_craft` | 读取暂存区 diff，给出 3 条可直接用的提交信息（简短 / 带作用域 / 详细），主题 ≤ 72 字符 |
| `changelog_build` | 把 git 区间（默认上一个 tag..HEAD）整理成 Keep a Changelog：Added / Changed / Fixed / Removed / Security，带短哈希；`BREAKING CHANGE` 在 Changed 中加粗 |
| `pr_draft` | 生成 PR 标题和五段正文：What changed / Why / How to test / Risk / Rollback |

| 命令 | 示例 |
| --- | --- |
| `/commit` | 查看暂存改动的 3 条候选提交信息 |
| `/commit --yes --pick=A` | 直接提交候选 A（可加 `--style=conventional`） |
| `/changelog` | 预览上一个 tag..HEAD 的更新日志 |
| `/changelog v0.1.0..HEAD --write --version=0.2.0` | 写入 `CHANGELOG.md` 顶部（先写 `.bak` 备份） |
| `/pr` | 相对 `main` 生成 PR 草稿（`/pr develop` 换基线分支） |

## 安全说明

- 不加 `--yes` 不提交任何内容。
- 写 `CHANGELOG.md` 前先备份 `CHANGELOG.md.bak`。
- 疑似密钥的暂存文件只列文件名并标注 `value hidden`。
- 零依赖、不联网、无遥测。

如果它帮你省了一次 review，⭐ [github.com/liuhange789/dsh-commit-craft](https://github.com/liuhange789/dsh-commit-craft)

MIT © liuhange