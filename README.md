# Shahar Xaosi

Brauzerda ishlaydigan ochiq dunyoli 3D jangari o'yin: orol-shahar, mashinalar, transport oqimi, portlashlar va topshiriqlar.

Shahar, mashinalar, personajlar, teksturalar va tovushlar kod orqali yaratiladi, tashqi model yoki rasm fayllari yo'q.

## Ishga tushirish

```bash
npm install
npm run dev
```

Keyin http://localhost:5173 manzilini oching.

Tayyor versiyani yig'ish (`dist/` papkasiga):

```bash
npm run build
```

## Boshqaruv

| Tugma | Vazifasi |
| --- | --- |
| WASD | yurish / haydash |
| Sichqoncha | qarash |
| Chap tugma (LMB) | otish |
| 1 / 2 / 3 | pistolet / avtomat / raketa |
| F | mashinaga o'tirish / tushish |
| Shift | yugurish |
| Space | sakrash / qo'l tormozi |
| R | ag'darilgan mashinani tiklash |
| H | signal |
| G | grafika sifati |
| P yoki F3 | FPS ko'rsatkichi |
| Esc | pauza |

## Topshiriqlar

Xaritadagi belgilar va ko'chadagi nurlar topshiriq boshlanadigan joyni ko'rsatadi:

- **Vayronkor**: vaqt tugaguncha mashinalarni yo'q qilish
- **Ko'cha poygasi**: nazorat nuqtalaridan o'tish
- **Kaskadyor**: mashinada uzoqqa sakrash

## Texnologiyalar

- [Three.js](https://threejs.org): grafika
- [Rapier](https://rapier.rs): fizika
- [Vite](https://vite.dev): yig'ish
