// 前端和後端共用。全形字先轉半形，中文輸入法打出來的「＠」才不會被當成錯的。
export const clean = (v) => (typeof v === 'string' ? v.normalize('NFKC').trim().toLowerCase() : '');
const shape = /^[a-z0-9_][a-z0-9_.+'&=~-]*@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/;
export const valid = (v) => v.length >= 6 && v.length <= 254 && v.indexOf('@') <= 64 && !v.includes('..') && !v.includes('.@') && shape.test(v);
