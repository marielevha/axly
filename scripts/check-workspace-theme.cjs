const assert=require('node:assert/strict'),path=require('node:path');
const {load,root}=require('./lib/load-typescript.cjs'),{workspaceThemeStyle,colorContrast}=load(path.join(root,'lib/workspace-theme.ts'));
for(const accent of ['#000000','#FFFFFF','#FFFF00','#00FFFF','#FF00FF','#FF0000','#00FF00','#0000FF','#EB6739','#123456','#abcdef']){
 const style=workspaceThemeStyle(accent);
 assert.equal(style['--workspace-accent'],accent.toUpperCase());
 assert(colorContrast(style['--workspace-on-accent'],accent)>=4.5);
 for(const background of ['#FFFFFF','#FDF4E5','#F9EFDB'])assert(colorContrast(style['--workspace-readable-light'],background)>=4.5);
 for(const background of ['#001E30','#103C55','#16465E'])assert(colorContrast(style['--workspace-readable-dark'],background)>=4.5);
 assert(!Object.keys(style).some(key=>['--axly-bg','--axly-text'].includes(key)));
}
for(const invalid of ['','red','url(evil)','</style>','#fff','#123456;background:red'])assert.equal(workspaceThemeStyle(invalid)['--workspace-accent'],'#EB6739');
console.log('PASS workspace colors: scoped palette, validated hex, readable light/dark text and contrasting button text for extreme colors');
