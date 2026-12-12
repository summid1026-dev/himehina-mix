# HIMEHINA Random Pair

非官方、非商业性质的 HIMEHINA 同人娱乐工具。使用原生 HTML、CSS、JavaScript，可直接部署到 GitHub Pages。

## 本地运行

由于浏览器会限制 file:// 直接读取 JSON，请在项目目录启动任意静态文件服务器，例如：

\`\`\`bash
python3 -m http.server 8000
\`\`\`

然后访问 http://localhost:8000/。开发用卡池筛选页在 http://localhost:8000/admin.html，不会从正式首页链接出。

## 更新卡牌数据

编辑 data/cards.json。每张卡牌只使用 id、series、number、image、enabled 五个字段。enabled: false 的卡牌不会进入抽卡池。筛选页可以搜索、启用/排除卡牌，并导出修改后的 JSON；将导出的文件覆盖 data/cards.json 即可生效。

当前清单按官方页面建立：第一弹 No.001–080，第二弹 No.001–080。image 字段直接引用官方缩略图 URL，不下载或重新托管图片。第二弹的 No.001、002、007、008、021、022、029、033 使用官网实际的 -black.webp 特殊文件名。项目保留本地占位图作为图片加载失败时的回退显示。

## 部署

将整个项目推送到 GitHub 仓库，在仓库 Settings → Pages 中选择分支和根目录即可。页面使用相对路径，支持部署在项目子目录。

官方集换卡网站：https://spc.himehina.jp/officialcard
