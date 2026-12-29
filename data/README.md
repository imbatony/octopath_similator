# 公共数据

此目录只保存模拟器需要的规范化公共资料，不保存玩家个人配置、原始响应、缓存或图片二进制。

## 开发数据接口

| 文件 | 用途 | 选择规则 |
| --- | --- | --- |
| `data/sources/vixay/characters.json` | CC0 英文角色、属性和完整技能原文 | 无国服字段时的稳定回退 |
| `data/sources/vixay/accessories.json` | CC0 普通、A4和专属饰品 | 不含主观Tier，只保留数值、效果和角色限制 |
| `data/sources/bwiki/characters.json` | 中文角色索引、国服优先属性、中文技能、结构化伤害字段和远程图片链接 | 国服显示与计算优先 |
| `data/sources/bwiki/equipment.json` | 中文武器、防具、首饰 | `weapons`、`armor`、`accessories` 分组；按 `server` 选择国服、日服或通用记录 |
| `data/sources/bwiki/bosses.json` | 中文Boss、难度盾数、弱点、技能和随从 | 只含页面公开事实，隐藏防御不猜测 |
| `data/characters/crosswalk.json` | CC0与BWiki角色ID映射 | 日文名NFC规范化后两侧唯一精确匹配 |
| `data/reports/validation.json` | 完整性、冲突、缺失和固定抽查报告 | 有 `errors` 时禁止发布 |

公共属性和个人修正必须分开。开发端以 `crosswalk.json` 关联来源层，不按显示名称或数组顺序关联；BWiki缺字段时回退CC0，玩家本地修正最后覆盖。

技能的 `combat` 由原文派生，不是完整战斗规则。`hitCount` 是基础总段数，“各 N 次”另存 `hitsPerType`；物理与属性混合攻击标记为 `mixed`。`potency` 只表示首个明确威力，不能代替其他必杀技等级。

`boostPotencies` 按原文顺序保存基础威力档（含四档，不等同于连续 BP 消耗值），未知档用 `null` 占位。`boostHitCounts` 单独保存各档攻击次数；`boostVariants` 按 `{ label, potencies }` 保留强化、追击或条件分支。只有分支时基础数组为空。未解析出威力时保留原文，不推测触发条件。

装备的 `server` 为 `china`、`japan` 或 `both`。同名中日页面数值或效果不同时保留为独立记录；完全相同时才合并为 `both`。开发端应优先选择 `china`，缺少国服记录时再回退 `both` 或由用户明确选择日服，不能只按名称合并。

装备的 `effects` 保存 BWiki「装备特性」文本，换行标签转为换行符；不将描述直接当作可执行倍率。空数组表示未采集到特性，不能据此断定游戏中没有效果。重新采集时先读取各源页面的特性，再合并变体；旧快照迁移不能恢复漏采的特性。采集写入前和发布校验时都检查暴伤项链、冰之符文2的增伤与上限。

头像不提交到仓库。角色记录仅保存BWiki远程缩略图和文件页链接；加载失败不得影响角色选择与计算。

## 当前快照与已知缺失

2026-12-28 全量刷新，2026-12-29 刷新 BWiki 装备、Boss、角色属性并补齐技能：

- CC0：244名角色、3743条去重技能、415件普通/A4/专属饰品。
- BWiki角色：294名有最大属性，191名有基础属性；269名已标记国服上线的角色共5156条技能记录，290名有远程缩略图。
- BWiki装备：1612件武器、403件防具、917件首饰；按页面名推断为国服2723、通用133、日服76。分别有991件武器、89件防具、790件首饰含特性，排除 `<battle_hide>` 后的背景故事。
- BWiki Boss：124页全部解析成功。
- 跨源角色映射：244/244唯一精确匹配，歧义0。
- 严格校验：错误0，12/12固定抽查通过。

补采前后的3072个来源页相同。特性文本不同的页面分开保存，新增58条首饰记录，不代表新增58件游戏道具。部分差异仅是译法不同；原通用记录拆分后，含服务器的装备ID会变化，不应按同名自动迁移个人配置。

[校验报告](reports/validation.json) 保留48条非阻断警告：CC0技能缺描述9、角色缺缩略图4、武器缺Grade 16、Boss缺盾数5、Boss缺弱点5、技能BP威力未知3、含威力但无法可靠表示的技能6。覆盖技能不代表所有效果都可计算。

### 第一阶段核对口径

- 武器 `souls.status` 表示模拟器是否启用魂槽，不等同于实机核实结果。默认 `unsupported`（1324条），边狱、神域、幸运及虚空第四阶中明确列出槽位的武器为 `supported`（288条，2至4槽各64、64、160条）。`slots` 保留顺序、重复槽位和上游名称，`bonuses` 保留奖励文本，不假设奖励累加。其他系列及未标系列的40条来源记录仅存入 `reportedSlots`、`reportedBonuses` 供复核，不启用。
- Boss 与随从：单难度的阶段值用 `shields.PHASE1` 等表示；多难度时 `shields.RANK1`、`shields.EX1` 等为初始盾数，`shieldPhases` 按难度保存含初始值的阶段序列。问号和省略号保留在 `shieldNote`，不推算未知阶段。B114–B118 的盾数、弱点仍无来源值。
- 角色：保留203名已有角色的3623条技能；按名称索引和角色序号补齐66名角色的1533条中文模块记录。来源修订见 `source.modules`，技能按角色及序号关联。模块中的 EX 次数、分级 SP 保留在 `costText`，不作为固定 SP；灯火档位可在 `boostVariants` 中分别记录 `hitCounts`。
- 属性：`stats.chinaFields` 仅列出国服明确覆盖的字段，其他已填值来自日服参考。报告 `statDifferences` 逐项列出双方数值及 `bwikiServer`。详见[核对依据](../docs/research-status.md#公共数据交付)。

## 来源与许可

来源和固定版本记录在 `data/sources.json`。

- `vixay/cotc`：CC0-1.0，固定到明确提交。
- BWiki：CC BY-NC-SA，通过 MediaWiki / Semantic MediaWiki API 采集；再发布须保留署名、非商业限制和兼容共享条件。

游戏名称、图标及其他相关权利归原权利人所有。无明确许可证的仓库只可作研究线索，不复制其整库数据。

## 重新生成

无需第三方依赖：

```powershell
node .\scripts\fetch-vixay-characters.mjs
node .\scripts\fetch-vixay-accessories.mjs
node .\scripts\fetch-bwiki-characters.mjs
node .\scripts\fetch-bwiki-equipment.mjs
node .\scripts\fetch-bwiki-bosses.mjs
node .\scripts\build-character-crosswalk.mjs
node .\scripts\validate-data.mjs
node --test
```

旧的BWiki装备schemaVersion 1产物可原地迁移：

```powershell
node .\scripts\migrate-bwiki-equipment.mjs
```

GitHub Raw不可用时，可将固定提交检出到仓库外，并用 `VIXAY_COTC_DATA_DIR` 指向其 `data` 目录。BWiki采集使用分页、小批修订和有限重试；批量修订接口失败时自动限速降级到单页读取，失败不会写入成功形状的空数据。

也可在 GitHub Actions 手动运行 **Collect public data**，下载 `public-data` 产物后再次在本地运行校验和测试。
