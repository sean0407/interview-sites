# 把一批截圖拼成一張，方便一次看：python3 tools/sheet.py <資料夾> <前綴> <欄數> <縮放>
import glob, sys
from PIL import Image
d, pre, c, sc = sys.argv[1], sys.argv[2], int(sys.argv[3]), float(sys.argv[4])
ims = [Image.open(f).convert('RGB') for f in sorted(glob.glob(f'{d}/{pre}-*.png'))]
ims = [i.resize((int(i.width * sc), int(i.height * sc))) for i in ims]
W, H = ims[0].size
o = Image.new('RGB', (c * (W + 8), -(-len(ims) // c) * (H + 8)), '#888')
for k, i in enumerate(ims):
    o.paste(i, ((k % c) * (W + 8), (k // c) * (H + 8)))
o.save(f'{d}/sheet-{pre}.png')
print(pre, len(ims), o.size)
