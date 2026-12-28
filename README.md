# 歧路旅人：大陆的霸者 · 战斗数值研究

目标是用 JavaScript 建立可复核的战斗数值模型，后续通过网页展示，并支持导入新旅人的头像和技能数据。目前仅包含伤害研究与命令行校准工具，尚未实现网页模拟器。

- [研究交接](docs/research-status.md)：本轮实测结论、实验配置与下一步。
- [项目需求与架构约束](docs/requirements.md)：数据归属、兼容性、模块边界及构建发布目标。
- [项目协作指令](AGENTS.md)：后续研究和开发应遵循的规则。
- [伤害计算研究](docs/damage.md)：候选公式、证据来源和待验证问题。
- [校准工具](calibrate.mjs)：在其他条件不变时，估算敌方有效防御，并用额外样本检查预测误差。
- [公共数据](data/README.md)：CC0 英文基础层、BWiki 中文层、角色映射、许可和质量报告。

## 运行校准工具

安装 Node.js 后，在项目根目录运行，无需安装第三方依赖：

```powershell
node .\calibrate.mjs 400 .\examples\calibration.csv
```

`400` 是不含装备的补正攻击力。CSV 使用 UTF-8、无表头，每行第一列是装备提供的对应攻击力总和，其余列是该配置下同一段攻击的伤害整数。每行至少记录一次伤害。

前两行必须使用不同的装备攻击力，工具用这两行的均值拟合直线。第三行起仅用于验证，不参与拟合。相对误差为 `(预测值 - 实测均值) / 实测均值`。

示例文件使用**合成数据**，预期有效防御为 100，第三组预测伤害为 6000。该例只说明工具用法，不是游戏实测证据。

## 更新公共数据

无需安装第三方依赖：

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

生成文件保留来源链接和许可信息；详见[公共数据说明](data/README.md)。

## 记录新实验

保留原始 CSV，并在同名 Markdown 文件中记录服务器、版本、日期、角色和支炎兽白值、装备、武器品级、技能及 BP、敌人和战斗状态。写明控制变量、筛选规则和异常样本。更新研究文档时，链接对应样本并说明结论适用的版本和条件。
