<div align="center">

<!-- Rainbow Divider Top -->
<img src="https://raw.githubusercontent.com/andreasbm/readme/master/assets/lines/rainbow.png" width="100%" alt="rainbow line" />

<br />

<!-- Animated Header Banner -->
<img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=800&size=28&pause=1000&color=4285F4&center=true&vCenter=true&width=700&lines=AI+INFO+CLASSIFIER+v3.0;Multi-Modal+Ticket+Routing+Engine;Made+by+PatCh_Works" alt="AI Info Classifier v3.0" />

<p align="center">
  <strong>Instant Multi-Modal Ticket Categorisation & Exigency Routing</strong><br />
  <em>Detects Exigency, Emergency, Crisis, Immediacy & Priority with zero-knowledge client-side encryption.</em>
</p>

<p align="center">
  <a href="https://parthjchauhan.github.io/classifier-app-project/">
    <img src="https://img.shields.io/badge/LIVE_DEMO-parthjchauhan.github.io-1a73e8?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Live Demo" />
  </a>
  <img src="https://img.shields.io/badge/Version-v3.0-4285f4?style=for-the-badge" alt="Version" />
  <img src="https://img.shields.io/badge/Made_by-PatCh__Works-0d1320?style=for-the-badge" alt="PatCh_Works" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white" />
  <img src="https://img.shields.io/badge/CSS3-1572B6?style=flat-square&logo=css3&logoColor=white" />
  <img src="https://img.shields.io/badge/JavaScript-ES6+-F7DF1E?style=flat-square&logo=javascript&logoColor=black" />
  <img src="https://img.shields.io/badge/Firebase-Auth_%26_Firestore-FFCA28?style=flat-square&logo=firebase&logoColor=black" />
  <img src="https://img.shields.io/badge/Encryption-AES--256--GCM-1e8e3e?style=flat-square&logo=securityscorecard&logoColor=white" />
  <img src="https://img.shields.io/badge/Gemini_API-Optional-8E75B2?style=flat-square&logo=googlegemini&logoColor=white" />
</p>

<!-- Rainbow Divider -->
<img src="https://raw.githubusercontent.com/andreasbm/readme/master/assets/lines/rainbow.png" width="100%" alt="rainbow line" />

</div>

## ✨ Overview

**AI Info Classifier v3.0** is a lightweight, client-side web application that decomposes unstructured text, log files, and screenshots into individual statements, classifies them across **5 institutional domains**, flags critical exigencies, and syncs everything securely using **AES-256-GCM encryption** inside **IndexedDB** and **Firebase Firestore**.

---

## 🚀 Key Features

| Feature | Description |
| :--- | :--- |
| **Multi-Modal Input Hub** | Supports **Raw Text**, **File & Logs** (`.txt`, `.csv`, `.log`, `.json`, `.md`), and **Image / Screenshot** uploads with drag-and-drop preview. |
| **Exigency & Priority Routing** | Automatically sorts statements into **Critical**, **High**, **Medium**, and **Low** urgency across 5 domains with an interactive **Donut Chart** filter. |
| **Create Response Modal** | One-click **User Reply** and **Internal Escalation** email drafts with copy-to-clipboard and `mailto:` support. |
| **Encrypted Private Workspace** | Passwords are protected via **PBKDF2-SHA256** and user tickets are encrypted locally using **AES-256-GCM** before saving to IndexedDB / Firestore. |
| **Guest Mode** | Explore the UI immediately without signing in. Prompts login when clicking **Categorise**, plus a dedicated **Log In / Sign Up** button inside **Settings**. |
| **Google Light & Dark Blue UI** | Mirrors a clean light/dark theme with **neon-red** hold-to-delete/clear actions and a **dark-interior Categorise button** that glows blue on hover. |
| **Orbiting Cursor Text Trail** | Smooth Google-colored floating text trail that orbits the pointer after 1 second of inactivity (toggleable in Settings, auto-disabled on mobile/touch). |

---

## 🗂️ Supported Domains

- 🔵 **Technical & Infrastructure** — Server outages, HTTP errors (`502`, `500`), network latency, lockouts
- 🟡 **Accounts & Finance** — Payment failures, refunds, payroll/ledger discrepancies, billing
- 🟢 **Facility & Services** — Hostel, cafeteria, water, sanitation, room maintenance
- 🔴 **Grievance & Escalation** — Harassment, intimidation, confidential complaints
- 🟣 **Academic & Admissions** — Transcripts, dean requests, graduation deadlines, exams

---

## 📁 Project Structure

```text
classifier-app-project/
├── index.html   # App layout, Auth Gate, Modals & Firebase Cloud Sync module
├── styles.css   # Google Light & Dark Blue design system, animations & responsive rules
├── script.js    # Web Crypto (AES-256-GCM), IndexedDB, Classifier, Donut Chart & UI logic
└── README.md    # Project documentation
