/**
 * 生成成员填报页的口令，并打印需要粘贴到两处的内容。口令不会写进任何文件。
 *   npm run submit:key                              默认网站地址
 *   npm run submit:key -- https://lab.example.com   换了域名之后
 */
import { randomBytes } from 'node:crypto';

const site = (process.argv[2] ?? 'https://nwpu-bcis-ahmi-lab.github.io').replace(/\/$/, '');
const key = randomBytes(18).toString('base64url');

console.log(`
① 网站仓库 → Settings → Secrets and variables → Actions → Secrets → New repository secret

Name:   SUBMIT_KEY
Secret: ${key}

② 私有仓库 members 的 README.md，把下面整段粘贴进去

# 成员填报

[打开填报表单](${site}/submit/#key=${key})

点开一次后，这台设备会记住，以后可以直接从网站页脚的“成员填报”进入。请不要把这个链接转发给组外的人。

③ 网站仓库 → Actions → 部署到 GitHub Pages → Run workflow，一两分钟后生效

口令只显示这一次。以后想更换，重新运行本命令，再把 ①② 换成新的内容。
`);
