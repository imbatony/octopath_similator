# 公共数据

此目录保存可由脚本重新生成的公共游戏资料，不保存玩家个人配置。

## 数据分层

- `data/sources/vixay/characters.json`：来自 `vixay/cotc` 固定提交的 CC0 英文基础数据，仅保留角色身份、职业、日期、攻击类型和基础/120级属性。完整上游技能库不复制进仓库。
- `data/sources/bwiki/characters.json`：通过 BWiki Semantic MediaWiki API 获取的中文角色索引，保留中文/日文名、职业、星级、国服日期和页面链接，不下载头像。
- `data/characters/crosswalk.json`：两来源之间的可审核映射。日文名先做 Unicode NFC 规范化，再要求两侧唯一且完全相同，不使用模糊音译；未匹配项只记录 ID，避免重复源数据。
- `data/reports/validation.json`：结构校验、跨源冲突和固定人工抽查结果。

来源和固定版本集中记录在 `data/sources.json`。BWiki 内容按站点声明采用 CC BY-NC-SA；使用或再发布时必须保留来源、遵守非商业限制，并以兼容方式共享。`vixay/cotc` 数据按 CC0-1.0 提供。游戏名称、图标及其他相关权利归原权利人所有。

重新生成：

```powershell
node .\scripts\fetch-vixay-characters.mjs
node .\scripts\fetch-bwiki-characters.mjs
node .\scripts\build-character-crosswalk.mjs
node .\scripts\validate-data.mjs
```

GitHub Raw 暂时不可用时，可将固定提交检出到仓库外，并通过 `VIXAY_COTC_DATA_DIR` 指向其 `data` 目录；脚本读取后仍生成相同的规范化结果。

固定抽查覆盖赛拉斯、欧修缇和亚久斯特，包括中文映射、职业、星级及基础物攻/属攻。原站更新可能造成字段缺失或格式变化；生成结果必须通过校验和测试后才能作为模拟器公共数据使用。武器、Boss、中文技能和头像不属于本阶段，后续分别建立管线。
