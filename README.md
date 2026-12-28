# SobTest — วิธีขึ้น Vercel

1. อัปโหลดโฟลเดอร์นี้ (ที่มี package.json) ขึ้น GitHub repo แล้ว Import ที่ vercel.com/new
2. ใส่ Environment Variable `SESSION_SIGNING_SECRET` เป็นข้อความสุ่มยาวอย่างน้อย 32 ตัว แล้ว Deploy
3. ในโปรเจกต์ Vercel: Storage > Create > Blob (เลือก Public) > Connect กับโปรเจกต์ แล้ว Redeploy
4. Firebase Console > Authentication > Settings > Authorized domains > เพิ่มโดเมน เช่น `ชื่อโปรเจกต์.vercel.app`

ใช้คอมแทนมือถือได้: `npm i -g vercel` แล้วรัน `vercel --prod` ในโฟลเดอร์นี้

ทดสอบในเครื่อง: `vercel dev` (มี API) หรือ `npm run dev` (หน้าเว็บอย่างเดียว)
