/* Adds the owner page upgrade at build time. */
const fs=require('fs'),f='public/owner/index.html';
fs.writeFileSync(f,fs.readFileSync(f,'utf8')
 .replace('</head>','<link rel="stylesheet" href="/owner/plus.css"></head>')
 .replace('</body>','<script src="/owner/plus.js"></script></body>'));
