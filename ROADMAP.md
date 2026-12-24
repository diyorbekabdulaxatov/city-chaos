# Reja

Ishlar muhimlik tartibida yozilgan: avval xatolar, keyin o'yinni qiziqarli qiladigan narsalar, oxirida katta qo'shimchalar. Bajarilganini `[x]` qilib belgilang.

## Hozir bor

- [x] 8×8 kvartalli orol-shahar: minoralar, turar joylar, park, plaza, avtoturargoh, plyaj, rampalar
- [x] 4 xil mashina: sedan, sport, taksi, furgon (fizika, shikast, yonish, portlash)
- [x] Transport oqimi va piyodalar (qochish, ragdoll)
- [x] 3 ta qurol: pistolet, avtomat, raketa
- [x] 3 ta topshiriq: Vayronkor, Ko'cha poygasi, Kaskadyor
- [x] Grafika: bloom, soyalar, bulutlar, 3 ta sifat darajasi (G)

## 1. Xatolar va barqarorlik

- [x] **Pauzada motor ovozi o'chmaydi.** `Game.pause()` ovozga tegmaydi, mashinada pauza qilinsa motor guvillab turadi. Pauzada `audio.ctx.suspend()`, davom etganda `resume()` chaqirish kerak.
- [x] **Pul va statistika saqlanmaydi.** Oddiy brauzerda sahifa yangilansa hammasi noldan boshlanadi. `localStorage`ga pul, vayron qilingan mashinalar soni va grafika sifatini yozish kerak (`main.js`).
- [x] **Xotira sizishi.** `Vehicle.dispose()` mashina g'ildiragi, chiroqlari va bamperi geometriyasini hamda soya materialini bo'shatmaydi. Mashinalar doim yaratilib-o'chirilib turgani uchun uzoq o'yinda xotira o'sadi. Geometriyalarni `carmesh.js`da turi bo'yicha keshlash kerak.
- [ ] **FPS o'lchovi.** Haqiqiy kompyuterda uchala sifat darajasida FPS o'lchanmagan. Ko'rsatkich tayyor (P yoki F3), endi uchala darajada o'lchab, natijani shu yerga yozish kerak. Maqsad: O'rta sifatda 60 FPS.
- [ ] **Render yukini kamaytirish.** Har bir mashina 30 dan ortiq alohida meshdan iborat. Bir xil materialli qismlarni birlashtirish kerak.
- [ ] Rampage'dagi raketa va avtomat o'qlari tugasa, ularni topshiriqdan tashqarida to'ldirib bo'lmaydi (2-bo'limdagi o'q-dori qutilari buni hal qiladi).

## 2. O'yin jarayoni

- [ ] **Politsiya va qidiruv darajasi.** 1-5 yulduz: jinoyatga qarab oshadi, ko'zdan g'oyib bo'lsa tushadi. Politsiya mashinalari ta'qib qiladi, yuqori darajada o't ochadi, qo'lga olinsa pul yo'qoladi.
- [ ] **Sog'liq va o'q-dori qutilari.** Hozir sog'liq faqat o'lib qayta tug'ilganda tiklanadi. Ko'chalarga yig'iladigan qutilar qo'yish.
- [ ] **Pulga ma'no berish.** Hozir pulni sarflab bo'lmaydi. Qurol do'koni, mashina ta'mirlash va bo'yash ustaxonasi.
- [ ] **Ko'proq topshiriq.** Taksi (yo'lovchi tashish), yetkazib berish, qochish (politsiyadan N soniya), raqib mashinalar bilan poyga.
- [ ] **Topshiriq darajalari.** Har safar bajarilganda qiyinlashadi va mukofot oshadi, eng yaxshi natija saqlanadi.
- [ ] **Yangi qurollar.** Drobovik, granata, mushtlashish.
- [ ] **Qurolli dushmanlar.** Hozir hech kim o'yinchiga qarshi kurashmaydi.

## 3. Dunyo va grafika

- [ ] **Kun va tun almashishi.** Tunda ko'cha chiroqlari, faralar va derazalar yonadi.
- [ ] **Ob-havo.** Yomg'ir, ho'l asfalt, tuman.
- [ ] **Svetoforlar.** Hozir mashinalar chorrahada bir-birini faqat oldidagi to'siq sifatida ko'radi.
- [ ] **Piyodalar yo'lni kesib o'tsin.** Hozir ular faqat o'z kvartali atrofida aylanadi.
- [ ] **Yaxshiroq modellar.** Personaj va mashinalarni erkin litsenziyali (CC0) glTF modellar bilan almashtirish. Har bir modelning manbasi va litsenziyasini yozib borish.
- [ ] **Mashina shikasti ko'rinsin.** Pachoqlangan kuzov, singan oyna, uchib ketgan g'ildirak.
- [ ] **Yangi joylar.** Port, ko'prik, tepalik, magistral, stadion.
- [ ] **Yangi transport.** Mototsikl, qayiq, yuk mashinasi.

## 4. Boshqaruv va interfeys

- [ ] **Sozlamalar oynasi.** Ovoz balandligi, sichqoncha sezgirligi, grafika sifati.
- [ ] **Telefon boshqaruvi.** Ekrandagi joystik va tugmalar, Past sifat avtomatik tanlanadi.
- [ ] **Geympad.** Gamepad API orqali.
- [ ] **Katta xarita** (M tugmasi) va tanlangan nuqtaga yo'l ko'rsatish.
- [ ] **Tillar.** Matnlarni bitta faylga yig'ib, o'zbek va ingliz tillarini qo'shish.
- [ ] **Musiqa.** Mashinada radio, erkin litsenziyali treklar.

## 5. Loyiha va chiqarish

- [ ] **Internetga joylash.** GitHub Actions orqali `dist/`ni GitHub Pages'ga chiqarish (`vite.config.js`dagi `base: './'` bunga tayyor).
- [ ] **README'ga skrinshot** va o'yin havolasi.
- [ ] **Litsenziya tanlash.** `package.json`da ISC yozilgan, lekin `LICENSE` fayli yo'q.
- [ ] **Avtomatik tekshiruv.** Har push'da `npm run build`, keyin o'yin xatosiz yuklanishini tekshiradigan Playwright testi.
- [ ] **Bundle hajmi.** JavaScript fayli taxminan 5 MB (gzip bilan 1.9 MB), asosiy sabab Rapier wasm. Uni alohida yuklash.

## 6. Uzoq muddatli

- [ ] **Onlayn o'yin.** Alohida server kerak (WebSocket), fizikani sinxronlash murakkab. 1 va 2-bo'limlar tugagach boshlash ma'qul.
- [ ] **Godot'ga ko'chirish.** Brauzer imkoniyati yetmay qolsa ko'rib chiqiladi.

## Keyingi qadam

1. 1-bo'limdagi uchta xato: pauzadagi ovoz, saqlash, xotira sizishi
2. FPS o'lchovi
3. GitHub Pages'ga joylash
4. Politsiya va qidiruv darajasi
