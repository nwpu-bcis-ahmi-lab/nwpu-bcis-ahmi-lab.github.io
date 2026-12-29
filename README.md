# BCIS-AHMI Lab 课题组主页

Astro + Tailwind CSS，构建产物是纯静态文件，不需要服务器和数据库。成员、成果、系统、活动各自只在一份 `.md` 里维护一次，页面之间的关联由构建自动完成。照片、视频和论文 PDF 存放在阿里云 OSS，网站本身只有约 2.4 MB。

## 页面

| 地址 | 内容 |
| --- | --- |
| `/` | 首屏与五个研究方向的滚动叙事、系统、近期成果、成员、活动、招生 |
| `/people/` | 团队名录与合作网络（圆内每根线是一次共同署名，由成果数据算出） |
| `/people/<ID>/` | 每位成员的主页，自动汇总其论文、专利、软著、系统与活动 |
| `/publications/` | 成果时间轴与检索，筛选条件写在地址里，可以直接分享链接 |
| `/showcase/` | 自研系统：三套脑控系统与 AI 地震科普系统的实验录像、现场视频、论文图与可交互的原理示意（示意数据为模拟，页面上有标注） |
| `/activities/` | 会议活动：学术会议、学术交流与项目进展 |
| `/life/` | 团队生活：团建活动与教书育人（毕业、答辩）。活动条目按 `category` 自动归到这两页之一 |
| `/submit/` | 成员填报：个人资料、成果、活动，并列出还缺哪些资料；入口只在页脚 |

## 本地运行

需要 Node.js 20.3 以上。

```powershell
npm install        # 首次执行
npm run dev        # 开发，http://localhost:4321
npm run build      # 构建到 dist/
npm run preview    # 预览构建结果
npm run check      # 类型检查
```

## 日常维护

### 成员更新资料（不需要会 Git）

1. 打开网站页脚的“成员填报”。**已有条目请先从右上角载入再改**，直接新填会多出一个重复的条目。
2. 点“下载更新包”，把 zip 发给网站负责人。照片会在浏览器里自动裁剪压缩，一起打包。
3. 负责人把 zip 解压到项目根目录（包内目录与仓库一致），提交推送即可上线。

研究团队页先按身份、再按入组年份排列，同一级里有照片的排在前面；要指定先后，在条目里填 `order`，数字小的在前。

会用 GitHub 的成员可以点“在 GitHub 提交”：新条目会预填好内容；修改已有条目时内容会先复制到剪贴板，在打开的编辑页粘贴后提交 Pull Request。

> 使用前请把 `src/config/site.ts` 里的 `github.repoUrl` 改成课题组真实的仓库地址。

### 成员填报只对组织成员开放

静态网站自己不能登录，所以身份由 GitHub 判断：填报页在构建时用口令加密，解锁链接只放在组织的私有仓库 `members` 里，不是组织成员的人打开它只会看到 404。

开启一次：

1. 在组织里新建仓库 `members`，选 **Private**，勾选 Add a README file。
2. 组织 Settings → Member privileges → Base permissions 选 **Read**。成员默认只能读组织的公开仓库，不改这一项就看不到 `members`；改了以后，组织里其他私有仓库也会对成员可见。
3. 在项目目录运行 `npm run submit:key`，按打印出来的说明，把口令填进网站仓库的 Secrets（名称 `SUBMIT_KEY`），把那段文字粘贴进 `members` 的 README。
4. 推送一次，或在 Actions 页面重新运行部署。

日常：

- **加人**：组织 → People → Invite member，填对方的 GitHub 用户名或邮箱；对方要在 7 天内从邮件接受邀请。
- **有人离开，或链接外传**：移出组织后重新运行 `npm run submit:key`，换掉两处内容，旧链接和已验证过的设备随即失效。
- **恢复公开**：删掉 `SUBMIT_KEY` 再部署一次即可。

这道校验防的是外人填报，不是保密：仓库是公开的，表单代码和站上资料在 GitHub 上本来就能看到。真正能改动网站的，只有对仓库有写权限的人。

### 批量导入论文

```powershell
npm run import:bib -- ./papers.bib
```

作者会按英文名自动匹配到组内成员并保持署名顺序，已存在的文件不会被覆盖。BibTeX 里带有 `abstract` 的会一并写入；没有的，把论文里的摘要原文补进条目的 `abstract`，页面上就从“内容简介”变成“摘要”。研究方向和准确日期也需要补充。日期可以只写到年或月；已录用但还没有卷期的论文，在 `indexing` 里写“已录用”或“网络首发”。

### 接入 B 站视频

在成果、系统或活动的 `.md` 里填写 `videoBvid`，播放按钮就会自动出现：

```yaml
videoBvid: "BV1xx411c7mD"
videoTitle: "视频标题"
```

也可以用 `videoUrl` 填写 OSS 上的 mp4，例如 `oss:videos/xxx.mp4`；系统条目还可以用 `previewUrl` 指定几秒钟的静音片段，首页展开该系统时会循环播放。课题组介绍视频在 `src/config/site.ts` 的 `featuredVideo` 中填写，填好后首屏会出现播放按钮。没有视频的条目在正式网站上不显示按钮；开发模式（`npm run dev`）下会显示“待接入”，并提示要改哪个文件。

### 照片、视频与论文：阿里云 OSS

条目里以 `oss:` 开头的地址都指向 OSS，例如 `avatar: "oss:people/li-hongqi.jpg"`、`pdfUrl: "oss:papers/preprint/hcft.pdf"`。网页需要的各种图片尺寸由 OSS 实时生成，只上传一份原图即可。

```powershell
npm run oss -- .\照片文件夹 activities/2027-icra      # 上传文件或文件夹
npm run oss -- .\原始材料 archive/2027 --private      # 上传为私有，只有持有密钥的人能下载
npm run oss -- --list                                 # 查看已有文件
npm run oss -- --sync                                 # 把 public/media 里的图片搬到 OSS，并改写条目中的引用
npm run oss -- --check                                # 检查读写策略是否安全，不需要密钥
```

上传图片时会自动转正、限制在 2400 像素以内，并清除拍摄信息（含定位）。首次使用前，在项目根目录新建 `.env`，写入两行密钥；这个文件不会提交到仓库，也不要把密钥写进其他文件：

```text
OSS_ACCESS_KEY_ID=…
OSS_ACCESS_KEY_SECRET=…
```

| OSS 目录 | 内容 |
| --- | --- |
| `people/` | 成员照片，文件名为成员 ID |
| `activities/<年份-活动>/` | 活动照片 |
| `systems/<系统>/` | 系统照片与封面 |
| `research/` | 论文中的结构图与曲线；PNG 会按原比例完整显示，点开看大图 |
| `videos/` | 实验录像与首页静音片段 |
| `papers/published/`、`papers/preprint/` | 可公开的全文：开放获取的正式版与 arXiv 预印本 |
| `archive/` | 私有归档：照片原图、未公开的视频、出版社正式版论文（如 `archive/papers/ieee/`） |

系统条目的图集里，某一项加上 `video: "oss:videos/xxx.mp4"`，这一格就变成视频：`src` 作为封面，点开播放。

论文全文只公开开放获取的正式版和预印本。从 IEEE Xplore 等处经学校授权下载的正式版 PDF（页脚印有“Authorized licensed use limited to …”）不能放到网站上，请用 `--private` 存进 `archive/papers/`；IEEE 允许作者在个人或机构网站公开录用稿（accepted manuscript），附上 IEEE 版权声明和 DOI 即可，放进 `papers/preprint/` 后在条目里填写 `pdfUrl`。

Bucket 名称、地域和自有域名在 `src/data/oss.json`。绑定自有域名后填写 `domain`（如 `https://media.example.com`），全站地址会一起切换，PDF 也会从直接下载变成在浏览器中打开。

不想用 OSS 时，也可以把 JPG 或 PNG 放进 `public/media/`，以 `/media/…` 引用，构建时会自动生成多档 WebP；填报页下载的更新包就是这样存放照片的，合并后运行一次 `--sync` 即可搬到 OSS。

### OSS 读写策略

1. **读写权限选“公共读”，不要用“公共读写”。** 控制台 → 该 Bucket → 权限控制 → 读写权限。公共读写意味着任何人都能上传和覆盖文件。也不要改成“私有”，否则网站会缺图。
2. **上传用 RAM 用户的密钥，不用主账号的。** 在 RAM 控制台新建只允许 API 访问的用户，授予下面的自定义策略：

   ```json
   {
     "Version": "1",
     "Statement": [
       { "Effect": "Allow", "Action": ["oss:PutObject", "oss:PutObjectAcl", "oss:GetObject"], "Resource": "acs:oss:*:*:bcis-ahmi-lab/*" },
       { "Effect": "Allow", "Action": "oss:ListObjects", "Resource": "acs:oss:*:*:bcis-ahmi-lab" }
     ]
   }
   ```

3. **防盗链。** 让图片、视频和 PDF 只能在网站里打开，直接打开视频地址会被拒绝。数据安全 → 防盗链，启用后这样填（协议要写全）：

   - 白名单 Referer，每行一个：

     ```text
     https://nwpu-bcis-ahmi-lab.github.io
     http://nwpu-bcis-ahmi-lab.github.io
     http://localhost:*
     *.console.aliyun.com
     ```

   - 黑名单 Referer：留空
   - 空 Referer：**不允许**
   - 截断 QueryString：允许

   保存后用手机（包括微信里）打开网站看一遍图片和视频。万一有设备看不到，把空 Referer 改回“允许”即可恢复，代价是直接打开视频地址又能下载。
4. 改完后运行 `npm run oss -- --check`，五项都是 ✓ 就可以了。网站不需要跨域（CORS）设置。

视频只供在线观看：播放器菜单和右键菜单里都没有下载，直接打开地址由防盗链拒绝。但能播放的内容就能被录屏，浏览器插件和抓取工具也可能拿到，不能外传的视频不要放到网站上。

### 尚未公开的条目

系统条目写上 `draft: true` 就不会出现在网站上，确认可以公开后删掉这一行。

### 成员头像

成员不填 `avatar` 时，会显示由其 ID 生成的脑地形图，同一个 ID 永远得到同一幅图；上传照片后自动替换。

### 修改文案与研究方向

课题组名称、单位、联系方式、首屏文字、研究方向、本科生名单、招生信息都在 `src/config/site.ts`。首页的滚动叙事依次对应五种形态，研究方向请保持五项，标题控制在 9 到 13 个字，这样五幕都断成两行、文字起点一致；`role` 是两字简称，用在成果时间轴和应用成果页。研究团队页的课题组介绍在同一文件的 `mission`。“加入我们”的合影由 `recruitment.photo` 指定，请用人物居中的横图；为避开背景里的路人，底部约八分之一会被裁掉。

各页右侧（手机上是右下角）常驻的“联系我们”由 `src/components/Contact.astro` 实现，两条来意的文字与预填的邮件标题在 `contact`，邮箱在 `contactEmail`，填写 `phone` 后会一并显示电话。

首屏标题写成两半：手机上各占一行，再宽的屏幕上连成一句，字号自动算到与画面同宽，换成别的句子也不用调。画面里的标注（“脑机接口”“肌电”“预处理、特征提取、分类”，以及每台设备行动时的一句说明）在同一文件的 `hero.marks`。

## 目录

```text
src/config/site.ts       全站配置
src/data/                OSS 配置与图片尺寸登记（由上传工具维护）
src/content/             数据：members / outputs / showcase / activities，每个条目一个 .md
src/content.config.ts    数据字段定义，构建时校验
src/pages/               页面
src/components/          组件
src/scripts/hero/        首屏画面：人物、三道解码面、四台设备与时间线（原生 WebGL2，无第三方依赖）
src/scripts/rings/       128 条线的六种形态，贯穿首屏与五个研究方向
src/scripts/demos/       脑控车辆的交互示意
src/lib/                 数据关联、OSS 地址、按词换行、脑地形图、BibTeX、YAML、ZIP
src/styles/global.css    主题色与基础样式
integrations/            构建期处理：标题字体裁剪、图片压缩
scripts/                 OSS 上传、BibTeX 导入、首屏人物网格生成
public/media/            可选：不放 OSS 的图片
课题组素材/              原始素材，只留在本机，不提交
```

## 视觉约定

- **颜色只表示活动。** 界面静息时是中性色，只有被触发、被选中或代表信号时才出现蓝（负电位）与红（正电位），取自脑地形图惯用的发散色图。数值在 `src/styles/global.css` 顶部，深浅两套主题各一组。
- **人用宋体，机器用 B612。** 标题与姓名用思源宋体（加 `font-song` 类），编号与读数用 B612，这是空客为驾驶舱显示屏定制的开源字体。两者均为 SIL OFL 许可。首屏与五个研究方向的大标题用同一款宋体的细字重（`font-display` 类），让笔画与画面的线稿相称。
- **大窗口等比放大。** 窗口宽过 1568 像素、高过 898 像素时，全站的根字号随窗口增长（`src/styles/global.css` 的 `html`），文字、图片与间距一起放大，首屏始终铺满，标题上方不会空出一截。写样式时尺寸请用 `rem`，写成固定像素的内容不会跟着放大；画布里的线宽与文字从 `src/scripts/zoom.ts` 取同一倍数。
- 构建时会把宋体裁剪到页面实际用到的字形。只有带 `font-song` 或 `font-display` 类的文字会被收集，新增标题时记得加上。字体源文件覆盖 GB2312 与常见姓名用字。
- **首屏是一个念头、两条路。** 上路是脑机接口（蓝）：脑电自头环引出，穿过预处理、特征提取、分类三道解码面，变成指令线通向设备，手全程不动。下路是肌电（红）：念头沿颈、肩、手臂下行，手握拢，臂环读出肌电，再通向设备。四幕轮流上演：只用脑开车，只用肌肉开机器人，两路协同让航行器下潜，只用脑开轮椅；指向哪台设备，就立即演哪一幕。人、解码面和设备用同一组平行切面与同一个朝向，画面直接贴着窗口底边，下面不留空白，也不放文字。
- 人物由 `scripts/build-figure.mjs` 中的数学公式生成，没有使用第三方模型，修改后运行 `npm run build:figure`。设备由 `src/scripts/hero/devices.ts` 搭建，解码面在 `panes.ts`；摆放位置和动作时间线在 `scene.ts`，其中 `ACTS` 决定哪台设备由哪一路控制、按什么顺序上演。改过首屏后，记得同时更新 `public/hero.webp`（不支持 WebGL 的浏览器看到的静态图）和 `public/og.jpg`（分享封面）。

## 部署：GitHub Pages

推送到 `main` 分支后，`.github/workflows/deploy.yml` 会自动构建并发布，约一两分钟生效。

1. **建仓库**：仓库名必须是 `<账号或组织名>.github.io`（全小写），网站地址就是 `https://<账号或组织名>.github.io/`。用其他仓库名时，网站会落在 `/仓库名/` 子路径下，站内链接会失效。GitHub 免费账号的 Pages 仓库必须是公开的；`.env`（密钥）、`课题组素材/` 和备份包已在 `.gitignore` 中排除，不会上传。
2. **推送代码**：在项目根目录执行 `git init`、`git add .`、`git commit`，再按 GitHub 新仓库页面上的提示 `git remote add origin …` 并 `git push -u origin main`。
3. **打开 Pages**：仓库 Settings → Pages → Build and deployment → Source 选 **GitHub Actions**。之后在 Actions 页面可以看到每次部署的进度。
4. **改链接**：把 `src/config/site.ts` 里的 `github.repoUrl` 改成这个仓库的地址，成员填报页的“在 GitHub 提交”才会跳到正确的位置。
5. **OSS 防盗链**：白名单里要有 `https://<账号或组织名>.github.io`，见上文“读写策略”。

### 以后换成自己的域名

1. 仓库 Settings → Pages → Custom domain 填写域名（如 `lab.example.com`）并保存。
2. 在域名解析处添加 CNAME 记录：主机记录填 `lab`，记录值填 `<账号或组织名>.github.io`。
3. 等证书签发后勾选 Enforce HTTPS（最长约 24 小时）。
4. 仓库 Settings → Secrets and variables → Actions → Variables 新建 `SITE_URL`，值为 `https://lab.example.com`，然后在 Actions 页面重新运行一次部署。
5. OSS 防盗链白名单加上新域名，再把 `src/data/oss.json` 的 `site` 改成新地址（只供检查命令使用）。网站链接都是根路径，页面不用改。

国内访问更快的方案是腾讯云 EdgeOne Makers（原 EdgeOne Pages）或阿里云 ESA Pages，但走中国内地节点时，域名需要完成 ICP 备案。
