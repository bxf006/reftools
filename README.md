# 冷媒物性 · 饱和温压互查

用原生 HTML、CSS、JavaScript 实现的静态工具，支持 **R290、R32、R410A、R134a、R454C**。可部署到 GitHub Pages，也提供双击打开的单文件离线版。

初始默认值：**R290 / 大气压力 101.325 kPa（绝压）/ 饱和温度 20℃ / 压力基准为绝压**。

## 使用功能

- 温度查压力、压力查温度，输入后即时更新，也可点击“查询”。
- 查询范围从 −40℃到所选模型的临界温度。
- R410A、R454C 分别显示泡点和露点；相包络回折区列出多个解。
- MPa、bar、kPa、psi 切换；支持表压、绝压。切换压力表示方式时保留同一物理压力。
- 饱和曲线、鼠标悬停读数、当前查询点和常用温压速查表。
- 配置默认冷媒、当地大气压力、默认饱和温度；保存到浏览器 localStorage。
- 临时查询不覆盖默认设置；设置面板的“恢复默认”先恢复表单，点击“保存并应用”后生效。
- 配置越界会提示，浏览器拒绝存储时明确告知“仅本次生效”。
- 复制查询结果、导出带中文表头的 CSV、下载单文件离线版。
- 手机响应式布局、键盘操作、打印布局。

界面使用紧凑布局：顶部只保留小标题，查询、曲线和速查表减少重复说明与留白。设置入口位于右下角，为 40 × 40 像素的悬浮图标按钮，悬停显示“默认设置”，支持键盘聚焦操作。

页面温度、压力读数统一保留 **3 位小数**，包括结果、速查表、临界参数、曲线刻度、悬停读数与复制文本。输入完成后也按三位小数显示；程序保留未舍入值，切换查询方向或单位不会把显示值当成新的计算值。原始物性数据、插值计算和 CSV 原始数据导出精度保持不变。

## 直接体验

已经构建好的 `dist/index.html` 和 `dist/refrigerant-pt-offline.html` 都可以双击打开；下载整个项目后，根目录的 `index.html` 也可以打开，因为数据通过普通脚本加载，不依赖 fetch 或 ES modules。

**分文件版需要保留同目录资源。单文件离线版只需一个 HTML，不发起任何运行依赖请求。** 外部数据来源链接仍需联网才能访问。

如自行从仓库克隆，先构建：

```sh
npm run build
npm start
```

然后打开 `http://127.0.0.1:4173/`。只需要 Node.js 20+，无需 npm install。Windows PowerShell 若限制运行 npm.ps1，可用 `npm.cmd run build` 和 `npm.cmd start`，或者直接运行：

```sh
node scripts/build.mjs
node scripts/serve.mjs
```

## 部署到 GitHub Pages

1. 创建 GitHub 仓库，将项目源文件上传到 `main` 分支。必须包含 `.github/workflows/deploy.yml`、`data/` 和 `scripts/` 等目录。
2. 在仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。
3. 打开 **Actions → Validate and deploy GitHub Pages → Run workflow**，或推送新提交触发。
4. 工作流安装固定版本的物性依赖，校验已提交的数据，构建分文件版和离线版，运行测试，全部通过后部署 `dist/`。
5. 在 Pages 设置或工作流部署记录中访问 `https://用户名.github.io/仓库名/`。

工作流支持 `main` 和 `master`。PR 只做校验和构建，不部署。仓库需要允许 GitHub Actions，并启用 GitHub Pages。

所有站内资源路径都使用 `./`，支持 GitHub 项目子路径。`dist/` 是构建产物，默认不提交 Git；Actions 自动生成。不要把 `.deps/` 或 `.venv/` 上传到仓库。

## 数据来源与范围

固定使用 **CoolProp 8.1.0、HEOS 后端**。版本、Git revision、配比、临界参数和生成方法记录在 `data/refrigerants.json`。数据生成不发生在用户浏览器中。

| 冷媒 | 模型 | 临界温度（约）| 临界绝压（约）|
|---|---|---:|---:|
| R290 | 纯工质 Propane | 96.740009℃ | 4.251165 MPa |
| R32 | 纯工质 | 78.105000℃ | 5.782645 MPa |
| R410A | 拟纯工质 R410A | 71.344000℃ | 4.901200 MPa |
| R134a | 纯工质 | 101.061967℃ | 4.059276 MPa |
| R454C | R454C.mix，R32 / R1234yf | 87.643360℃ | 4.370460 MPa |

R454C 名义质量配比为 R32 / R1234yf = 21.5 / 78.5；库内预定义混合物使用转换后的摩尔分数，不能把质量比例直接传给摩尔分数接口。

**R454C 的模型区别和临界极近区限制：**

- CoolProp 8.x 使用更新的 R32 / R1234yf 模型及 R1234yf 状态方程，结果与 7.2 等旧版本和厂家旧版资料可能有差异。本工具不会把其他来源的 85.7℃临界参数拼接到当前曲线上。
- 低温段用饱和计算；70℃以上采用相包络引导，在固定总体组分相密度下求解两相等压与各组分逸度相等条件。避免普通 QT 求解在近临界区失败或返回等密度平凡解。
- 极近临界核心段使用原生相包络节点与模型临界极限点，剔除已越过临界密度却仍标为露点的原生节点。**该核心段未取得独立插值误差界限。页面、复制结果、CSV 对 87.5℃以上均注明“仅作趋势参考”。**
- 支持查询到临界温度，但这不意味着每种混合物在该温度只有一个饱和压力。在临界温度，可能同时存在普通露点支上的交点和临界极限点。
- 混合物的临界点、最高两相温度点、最高两相压力点可能不同。数据内部保留少量超过临界温度的包络延续节点，以正确表示曲线拓扑；对外查询和 CSV 仅返回 −40℃到临界温度内的数据。

如果用途要求 R454C 全部临界极近区都具有可保证的数值精度，需要更换或补充经独立验证的参考数据，再去掉对应限制标记。

## 插值、单位与精度

常规段温度步长 0.1℃，纯工质及拟纯工质临界附近增加采样节点。R454C 高温包络按密度参数细分，并单独求取压力回折极值，避免反查在极值附近漏解。

前端统一使用分段线性曲线枚举交点，正反向查询使用同一条曲线。当前规模约一万个节点，逐段求交无需引入额外运行依赖。普通非临界区可保持非常小的插值误差；显示的小数位数并不代表物理模型的绝对准确度。

校验阈值（相对于同版本 EOS，而非实验真值）：

- 压力相对插值误差 ≤ 0.1%。
- 反向温度插值误差 ≤ 0.02℃。
- **R454C 极近临界核心段明确排除在独立误差保证之外。**

实际样本数量和最大误差见 `data/validation-report.json`。验证包括常规段相邻节点中点、随机非节点、独立密度参数高温 VLE 状态、全范围覆盖和正反向一致性。校验失败即停止部署，不跳过失败样本。

内部温度单位为 ℃（进入 EOS 时转 K），压力为绝对压力 Pa：

```text
绝压 Pa = 显示表压 × 单位系数 + 大气压力 kPa × 1000
表压 = 绝压 − 大气压力
```

负表压可以有效；换算后的绝对压力必须大于 0。大气压力的修改不会改变同一温度的饱和绝对压力。

## 开发、测试和更新数据

仅开发界面、构建和运行 JS 测试，不需要 Python：

```sh
npm run build
npm test
```

重新生成或独立验证物性数据，需要 Python 3.12（建议使用虚拟环境）：

```sh
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS / Linux: source .venv/bin/activate
python -m pip install -r requirements.txt
python scripts/generate_data.py
python scripts/validate_data.py --write-report
npm run build
npm test
```

只验证已提交数据及报告：

```sh
python scripts/validate_data.py
```

修改数据后必须重新生成校验报告。JSON 和浏览器 JS 数据包装文件必须同时提交，校验脚本会检查一致性。部署时验证已提交数据，不自动重新生成，避免用户访问的模型和数据随依赖变化。

## 目录

```text
index.html                     页面结构
css/style.css                  视觉与响应式样式
js/core.js                     插值、反查、单位、配置、CSV
js/app.js                      页面交互、曲线、设置、复制与导出
data/refrigerants.json         可审查的物性数据与元信息
data/refrigerants.js           同一份数据的普通脚本包装
data/validation-report.json    数据哈希与数值校验报告
scripts/properties.py         固定模型及混合物 VLE 求解
scripts/generate_data.py       生成物性数据
scripts/validate_data.py       独立数值校验
scripts/build.mjs              静态版和单文件离线版构建
scripts/serve.mjs              本地静态预览服务
scripts/package_project.py     打包完整项目 ZIP
tests/                         核心行为和打包测试
.github/workflows/deploy.yml   校验、构建、测试和 Pages 部署
```

设置以页面目录为作用域保存在当前浏览器 localStorage，未连接云端或服务器，不会跨浏览器、跨设备同步。本项目没有统计脚本或运行时 CDN。

## 绝压默认值与浏览器缓存

压力基准默认选择绝压。程序直接读取下拉框的初始选择，并在渲染时同步控件与计算状态；结果标题会明确注明“绝压”或“表压”，另一种压力仅作为辅助参考。

以 R290 / 20℃ / 大气压力 101.325 kPa 为例，绝压显示 **0.836 MPa**，对应表压显示 **0.735 MPa**；仅显示格式做四舍五入。

构建后的 `dist/index.html` 为 CSS 和 JS 资源附加基于文件内容的版本参数，避免更新 HTML 后继续使用缓存的旧计算脚本。推荐部署整个 `dist/`，或使用项目自带的 Actions 工作流。若直接从仓库根目录发布，更新时请同时提交 `index.html` 和 `js/app.js`，并更新脚本 URL 的 `v` 参数。

如果旧页面已经打开，部署新文件后仍需要重新加载该页面；仍不一致时按 Ctrl+F5 强制刷新。

## 参考与许可

- [CoolProp 官方文档](https://coolprop.org/)
- [CoolProp 高层饱和计算接口](https://coolprop.org/coolprop/HighLevelAPI.html)
- [CoolProp R454C 模型更新讨论与作者说明](https://github.com/CoolProp/CoolProp/discussions/3198)
- [GitHub Pages 自定义工作流](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

本项目源代码按 MIT 许可发布。CoolProp 的许可与第三方来源说明见 `THIRD_PARTY_NOTICES.md` 和 `LICENSES/CoolProp-MIT.txt`。
