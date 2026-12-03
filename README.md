# BPMN Token Simulator Studio

Aplikasi web BPMN berbasis **bpmn-js** dan **bpmn-js-token-simulation** dengan kustomisasi animasi token dan pilihan interaktif (**Yes / No / Custom**) per elemen.

## Fitur Utama
- **Desain BPMN Lengkap**: Buat, edit, hubungkan elemen BPMN, import/export `.bpmn` XML, dan export `.svg`.
- **Simulasi Token Kustom**:
  - Kontrol **Start**, **Pause/Resume**, **Step**, dan **Reset**.
  - Pengaturan kecepatan (`0.2x`–`4.0x`), easing kurva gerakan, jeda per elemen, bentuk token (`Circle`, `Ring`, `Diamond`, `Badge`), ukuran, warna, efek glow, dan jejak partikel.
- **Pilihan Interaktif per Elemen (Yes / No / Custom)**:
  - Aktifkan pertanyaan/pilihan saat token tiba di elemen mana saja (Task, Gateway, Event, dll).
  - Template cepat (`Yes / No`, `Approve / Reject`, `Pass / Fail / Retry`) atau buat pilihan custom dan arahkan ke `SequenceFlow` tujuan.
  - Tampilan **Floating Card di Elemen** atau **Modal Dialog**.
- **Native Sim**: Mode bawaan `bpmn-js-token-simulation`.

## Cara Menjalankan
```bash
python3 -m http.server 8765
```
Lalu buka `http://localhost:8765` di browser.
