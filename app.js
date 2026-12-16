// Membuat peta dan memusatkannya di Palembang.
const map = L.map("map").setView([-2.9909, 104.7567], 13);

// Mengambil gambar peta dari OpenStreetMap.
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "&copy; OpenStreetMap contributors"
}).addTo(map);


// Ikon khusus rumah sakit berbentuk pin merah dengan tanda plus.
const hospitalIcon = L.divIcon({
  className: "custom-map-marker",
  html: '<div class="hospital-pin"><span>+</span></div>',
  iconSize: [38, 46],
  iconAnchor: [19, 43],
  popupAnchor: [0, -40],
  tooltipAnchor: [0, -38]
});

const ambulanceIcon = L.divIcon({
  className: "custom-map-marker",
  html: `
    <div class="ambulance-pin">
      <svg viewBox="0 0 72 50" aria-hidden="true">
        <rect x="19" y="7" width="14" height="7" rx="3.5" fill="#DB1A1A"/>
        <path d="M23 7V5M29 7V5" stroke="#DB1A1A" stroke-width="2" stroke-linecap="round"/>
        <rect x="14" y="13" width="48" height="27" rx="8" fill="#fff" stroke="#2C687B" stroke-width="2.5"/>
        <path d="M45 14h8a6 6 0 0 1 5 3l4 7v14H45z" fill="#fff" stroke="#2C687B" stroke-width="2.5" stroke-linejoin="round"/>
        <rect x="19" y="18" width="13" height="10" rx="2.5" fill="#BDEAF3"/>
        <path d="M48 17h5a3 3 0 0 1 2.5 1.4l3.2 5.1H48z" fill="#BDEAF3"/>
        <path d="M35 21h4v4h4v4h-4v4h-4v-4h-4v-4h4z" fill="#DB1A1A"/>
        <path d="M17 34h40" stroke="#DB1A1A" stroke-width="3" stroke-linecap="round"/>
        <circle cx="25" cy="40" r="5" fill="#254451"/>
        <circle cx="25" cy="40" r="2" fill="#D9F0EF"/>
        <circle cx="53" cy="40" r="5" fill="#254451"/>
        <circle cx="53" cy="40" r="2" fill="#D9F0EF"/>
        <circle cx="52" cy="28" r="1.2" fill="#2C687B"/>
        <circle cx="57" cy="28" r="1.2" fill="#2C687B"/>
        <path d="M52 31q2.5 2 5 0" fill="none" stroke="#2C687B" stroke-width="1.2" stroke-linecap="round"/>
      </svg>
    </div>`,
  iconSize: [56, 44],
  iconAnchor: [28, 22],
  tooltipAnchor: [0, -20]
});

// Data rumah sakit yang akan ditampilkan dan dibandingkan.
const hospitals = [
  { name: "RSUP Dr. Mohammad Hoesin", lat: -2.9678, lng: 104.7502 },
  { name: "RS RK Charitas", lat: -2.9774, lng: 104.7523 },
  { name: "RS Siloam Sriwijaya", lat: -2.9972, lng: 104.7511 },
  { name: "RSUD Siti Fatimah", lat: -2.9482931, lng: 104.7345504 },
  { name: "RS Hermina", lat: -2.9559237, lng: 104.74846 },
  { name: "RS PKU Muhammadiyah Plaju", lat: -3.0003649, lng: 104.8163221 }
];

// Membuat marker tetap dan popup untuk setiap rumah sakit.
const hospitalMarkers = [];
hospitals.forEach((hospital) => {
  const marker = L.marker([hospital.lat, hospital.lng], { icon: hospitalIcon })
    .addTo(map)
    .bindPopup(hospital.name)
    .bindTooltip(hospital.name, {
      direction: "top",
      className: "map-label"
    });
  hospitalMarkers.push(marker);
});

let ambulanceMarker = null;
let routeLayers = [];
const routeLayersByHospital = new Map();
const hospitalResultButtons = new Map();
let routeRequestId = 0;
const routeColor = "#047857";
const routeOpacity = 0.68;

const hasil = document.getElementById("hasil");
const tombolCari = document.getElementById("cari-rute");
let ambulanceAudioContext = null;

// Buat pola sirene ambulans dua nada tanpa file audio tambahan.
function bunyikanSireneAmbulans() {
  const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextConstructor) {
    console.warn("Browser tidak mendukung suara sirene.");
    return Promise.resolve();
  }

  return (async () => {
    try {
      if (!ambulanceAudioContext) {
        ambulanceAudioContext = new AudioContextConstructor();
      }
      if (ambulanceAudioContext.state === "suspended") {
        await ambulanceAudioContext.resume();
      }

      const duration = 1.5;
      const startTime = ambulanceAudioContext.currentTime;
      const oscillator = ambulanceAudioContext.createOscillator();
      const volume = ambulanceAudioContext.createGain();
      const noteDuration = duration / 6;
      const notes = [880, 660, 880, 660, 880, 660];

      oscillator.type = "triangle";
      oscillator.frequency.setValueAtTime(notes[0], startTime);
      notes.slice(1).forEach((note, index) => {
        oscillator.frequency.linearRampToValueAtTime(
          note,
          startTime + (index + 1) * noteDuration
        );
      });

      volume.gain.setValueAtTime(0.0001, startTime);
      volume.gain.exponentialRampToValueAtTime(0.35, startTime + 0.08);
      volume.gain.setValueAtTime(0.35, startTime + duration - 0.1);
      volume.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      oscillator.connect(volume);
      volume.connect(ambulanceAudioContext.destination);

      return await new Promise((resolve) => {
        oscillator.addEventListener("ended", () => {
          oscillator.disconnect();
          volume.disconnect();
          resolve();
        }, { once: true });
        oscillator.start(startTime);
        oscillator.stop(startTime + duration);
      });
    } catch (error) {
      console.warn("Suara sirene tidak dapat diputar.", error);
    }
  })();
}

// Menghapus garis rute yang lama agar tidak menumpuk dengan hasil baru.
function hapusRuteLama() {
  routeLayers.forEach((layer) => {
    if (map.hasLayer(layer)) map.removeLayer(layer);
  });
  routeLayers = [];
  routeLayersByHospital.clear();
  hospitalResultButtons.clear();
}

// Tampilkan satu rute saja agar peta tetap jelas dan label jalan terbaca.
function sorotRuteRumahSakit(selectedHospital) {
  routeLayersByHospital.forEach((layer, hospital) => {
    const selected = hospital === selectedHospital;
    layer.setStyle({
      color: routeColor,
      opacity: routeOpacity,
      weight: 5
    });

    if (selected && !map.hasLayer(layer)) {
      layer.addTo(map);
    } else if (!selected && map.hasLayer(layer)) {
      map.removeLayer(layer);
    }
  });

  hospitalResultButtons.forEach((button, hospital) => {
    const selected = hospital === selectedHospital;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

// Dipanggil saat titik ambulans berubah, supaya rute sebelumnya tidak dianggap baru.
function lokasiAmbulansBerubah(pesan) {
  routeRequestId += 1;
  hapusRuteLama();
  tombolCari.disabled = false;
  tombolCari.textContent = "Cari Rute Sekarang";
  hasil.textContent = pesan;
}

// Membuat atau memindahkan marker untuk lokasi ambulans yang dipilih.
function pilihLokasiAmbulans(location, pesan) {
  if (ambulanceMarker) {
    ambulanceMarker.setLatLng(location);
  } else {
    ambulanceMarker = L.marker(location, {
      icon: ambulanceIcon,
      draggable: true
    }).addTo(map)
      .bindTooltip("Ambulans · seret untuk memindahkan", {
        direction: "top",
        className: "map-label"
      });

    // Jika marker digeser, perbarui status dan hapus rute lama.
    ambulanceMarker.on("dragend", () => {
      lokasiAmbulansBerubah("Lokasi ambulans diperbarui. Cari rute lagi.");
    });
  }

  lokasiAmbulansBerubah(pesan);
}

// Klik peta untuk membuat marker ambulans atau memindahkan marker yang sudah ada.
map.on("click", (event) => {
  pilihLokasiAmbulans(
    event.latlng,
    "Lokasi ambulans dipilih. Tekan tombol untuk mencari rute."
  );
  lanjutkanPanduanKePencarian();
});

// Meminta data jarak dan waktu jalan dari titik ambulans ke semua rumah sakit.
async function getRoadDistances(start) {
  // OSRM meminta koordinat dengan urutan longitude,latitude.
  const coordinates = [
    `${start.lng},${start.lat}`,
    ...hospitals.map((hospital) => `${hospital.lng},${hospital.lat}`)
  ].join(";");
  const destinations = hospitals.map((_, index) => index + 1).join(";");
  const url =
    `https://router.project-osrm.org/table/v1/driving/${coordinates}` +
    `?sources=0&destinations=${destinations}&annotations=distance,duration`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error("Gagal meminta data jarak dan waktu ke OSRM.");
  }

  const data = await response.json();
  if (
    data.code !== "Ok" ||
    !data.distances ||
    !data.durations ||
    !data.distances[0] ||
    !data.durations[0]
  ) {
    throw new Error("OSRM tidak memberikan data jarak dan waktu yang lengkap.");
  }

  // Pasangkan data jarak dan waktu dengan rumah sakit yang sesuai.
  return hospitals
    .map((hospital, index) => ({
      hospital,
      distance: data.distances[0][index],
      duration: data.durations[0][index]
    }))
    .filter((item) =>
      Number.isFinite(item.distance) && Number.isFinite(item.duration)
    );
}

function hitungHaversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371; // Radius bumi dalam km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

async function getFallbackCandidates(start) {
  // Validasi batas wilayah Palembang (sama seperti di app.py)
  const isInsidePalembang =
    start.lat >= -3.1162084 &&
    start.lat <= -2.8545935 &&
    start.lng >= 104.6137224 &&
    start.lng <= 104.8606248;

  if (!isInsidePalembang) {
    throw new Error("Lokasi ambulans berada di luar cakupan wilayah Palembang.");
  }

  return hospitals
    .map((hospital) => ({
      hospital,
      distance: hitungHaversineKm(start.lat, start.lng, hospital.lat, hospital.lng) * 1000,
      duration: null,
    }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 2);
}


// Meminta bentuk geometri jalan untuk satu rumah sakit.
async function getRouteGeometry(start, hospital) {
  const coordinates =
    `${start.lng},${start.lat};${hospital.lng},${hospital.lat}`;
  const url =
    `https://router.project-osrm.org/route/v1/driving/${coordinates}` +
    "?overview=full&geometries=geojson";
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Gagal meminta bentuk rute ke ${hospital.name}.`);
  }

  const data = await response.json();
  if (
    data.code !== "Ok" ||
    !data.routes ||
    data.routes.length === 0 ||
    !data.routes[0].geometry
  ) {
    throw new Error(`OSRM tidak menemukan rute ke ${hospital.name}.`);
  }

  // Kembalikan geometri yang dapat digambar Leaflet.
  return data.routes[0].geometry;
}

// Siapkan rute OSRM; rute baru ditambahkan ke peta saat dipilih.
function gambarRuteJalan(geometry, hospital) {
  const routeLine = L.geoJSON(geometry, {
    style: {
      color: routeColor,
      weight: 5,
      opacity: routeOpacity
    }
  });

  routeLayers.push(routeLine);
  routeLayersByHospital.set(hospital, routeLine);
}

// Gambar garis putus-putus jika bentuk rute jalan gagal didapat.
// Garis langsung ini hanya fallback, bukan rute jalan yang bisa diikuti.
function gambarRuteFallback(start, hospital) {
  const directLine = L.polyline(
    [start, [hospital.lat, hospital.lng]],
    {
      color: routeColor,
      weight: 5,
      opacity: routeOpacity,
      dashArray: "10 8"
    });

  routeLayers.push(directLine);
  routeLayersByHospital.set(hospital, directLine);
}

// Tampilkan nama rumah sakit, jarak, waktu, dan jenis garis pada halaman.
function tampilkanHasil(candidate, index, rankingJalan, ruteJalanTersedia) {
  const item = document.createElement("button");
  item.type = "button";
  item.className = "hospital-result";
  item.setAttribute("aria-pressed", "false");
  const nama = candidate.hospital.name;
  const rincian = document.createElement("span");
  rincian.className = "hospital-result-details";
  const catatanRute = ruteJalanTersedia
    ? "Rute jalan tersedia."
    : "Garis putus-putus adalah garis langsung, bukan rute jalan.";

  if (rankingJalan) {
    const jarakKm = (candidate.distance / 1000).toFixed(1);
    const waktuMenit = Math.round(candidate.duration / 60);
    rincian.textContent =
      `${jarakKm} km · sekitar ${waktuMenit} menit. ${catatanRute}`;
  } else {
    const jarakKm = (candidate.distance / 1000).toFixed(1);
    rincian.textContent =
      `${jarakKm} km garis lurus (bukan jarak jalan). ${catatanRute}`;
  }

  const title = document.createElement("span");
  title.className = "hospital-result-name";
  title.textContent = `${index + 1}. ${nama}`;
  item.setAttribute("aria-label", `Tampilkan rute menuju ${nama}`);
  item.append(title, rincian);
  item.addEventListener("click", () => {
    const hospitalIndex = hospitals.indexOf(candidate.hospital);
    const marker = hospitalMarkers[hospitalIndex];

    // Ganti jalur yang tampil sesuai rumah sakit yang dipilih.
    sorotRuteRumahSakit(candidate.hospital);

    // Geser ke rumah sakit tanpa mengubah tingkat zoom.
    map.panTo([candidate.hospital.lat, candidate.hospital.lng]);
    marker.openPopup();
  });
  hasil.append(item);
  hospitalResultButtons.set(candidate.hospital, item);
}

// Mencari dua rumah sakit terbaik, menggambar rute, lalu menampilkan hasilnya.
async function prosesPencarianRumahSakit() {
  if (!ambulanceMarker) {
    hasil.textContent = "Pilih lokasi ambulans di peta terlebih dahulu.";
    return;
  }

  // Nomor ini membantu mengabaikan hasil pencarian lama setelah lokasi berubah.
  const pencarianIni = ++routeRequestId;
  const start = ambulanceMarker.getLatLng();
  let candidates;
  let rankingJalan = true;

  hapusRuteLama();
  tombolCari.disabled = true;
  tombolCari.textContent = "Sedang mencari...";
  hasil.textContent = "Memvalidasi lokasi ambulans...";

  let fallbackCandidates;
  try {
    fallbackCandidates = await getFallbackCandidates(start);
  } catch (error) {
    hasil.textContent = error.message;
    tombolCari.disabled = false;
    tombolCari.textContent = "Cari Rute Sekarang";
    return;
  }

  const suaraMulai = bunyikanSireneAmbulans();
  hasil.textContent = "Sedang mencari waktu dan jarak rute...";

  try {
    // Pelajaran 8: urutkan waktu tercepat, lalu jarak jalan terpendek.
    const results = await getRoadDistances(start);
    candidates = results
      .sort((a, b) => a.duration - b.duration || a.distance - b.distance)
      .slice(0, 2);

    if (candidates.length === 0) {
      throw new Error("OSRM tidak menemukan rumah sakit yang dapat dirutekan.");
    }
  } catch (error) {
    // Jika OSRM Table gagal, gunakan kandidat jarak garis lurus dari Flask.
    console.warn("Data jarak jalan gagal; memakai hasil fallback Flask.", error);
    rankingJalan = false;
    candidates = fallbackCandidates;
  }

  // Jika lokasi ambulans berubah selama menunggu OSRM, abaikan hasil lama.
  if (pencarianIni !== routeRequestId) return;

  hasil.replaceChildren();
  const keterangan = document.createElement("p");
  keterangan.textContent = rankingJalan
    ? "Dua hasil diurutkan berdasarkan waktu tercepat, lalu jarak jalan:"
    : "OSRM tidak tersedia. Urutan memakai perkiraan jarak garis lurus:";
  hasil.append(keterangan);

  // Coba ambil geometri untuk kedua rute. Satu rute gagal tidak menghentikan lainnya.
  const geometriRute = rankingJalan
    ? await Promise.all(
      candidates.map(async (candidate) => {
        try {
          return await getRouteGeometry(start, candidate.hospital);
        } catch (error) {
          console.warn(`Rute ke ${candidate.hospital.name} gagal.`, error);
          return null;
        }
      })
    )
    : candidates.map(() => null);

  // Periksa lagi supaya jawaban lama tidak menggambar rute dari lokasi sebelumnya.
  if (pencarianIni !== routeRequestId) return;

  candidates.forEach((candidate, index) => {
    const geometry = geometriRute[index];
    const ruteJalanTersedia = geometry !== null;

    if (ruteJalanTersedia) {
      gambarRuteJalan(geometry, candidate.hospital);
    } else {
      // Tampilkan garis cadangan jika rute jalan tidak bisa diambil.
      gambarRuteFallback(start, candidate.hospital);
    }

    tampilkanHasil(candidate, index, rankingJalan, ruteJalanTersedia);
  });

  // Saat pencarian selesai, hanya rute rumah sakit peringkat pertama yang ditampilkan.
  sorotRuteRumahSakit(candidates[0].hospital);

  // Atur zoom berdasarkan rute pertama saja; rute alternatif tetap tersembunyi.
  const firstRoute = routeLayersByHospital.get(candidates[0].hospital);
  if (firstRoute) {
    const bounds = firstRoute.getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 15 });
    }
  }

  tombolCari.textContent = "Rute siap";
  await suaraMulai;
  await bunyikanSireneAmbulans();
  tombolCari.disabled = false;
  tombolCari.textContent = "Cari Rute Lagi";
}

// Menghubungkan tombol HTML dengan fungsi pencarian di atas.
tombolCari.addEventListener("click", prosesPencarianRumahSakit);

const formPencarianLokasi = document.getElementById("form-pencarian-lokasi");
const inputPencarianLokasi = document.getElementById("input-pencarian-lokasi");
const hasilPencarianLokasi = document.getElementById("hasil-pencarian-lokasi");
let nomorPencarianLokasi = 0;

// Cari alamat/tempat dengan Nominatim dan tampilkan pilihan di bawah form.
formPencarianLokasi.addEventListener("submit", async (event) => {
  // Mencegah form memuat ulang seluruh halaman.
  event.preventDefault();

  const kataKunci = inputPencarianLokasi.value.trim();
  if (!kataKunci) {
    hasilPencarianLokasi.textContent = "Ketik alamat atau nama tempat dahulu.";
    return;
  }

  // Nomor pencarian mencegah hasil lama menggantikan hasil yang lebih baru.
  const pencarianIni = ++nomorPencarianLokasi;
  hasilPencarianLokasi.replaceChildren();
  hasilPencarianLokasi.textContent = "Sedang mencari lokasi...";

  // Batas kotak pencarian Palembang: barat, utara, timur, selatan.
  const viewbox = "104.6137224,-2.8545935,104.8606248,-3.1162084";
  const parameters = new URLSearchParams({
    format: "jsonv2",
    limit: "5",
    countrycodes: "id",
    bounded: "1",
    viewbox,
    q: `${kataKunci}, Palembang, Sumatera Selatan`
  });
  const url =
    `https://nominatim.openstreetmap.org/search?${parameters.toString()}`;

  try {
    // Minta hasil pencarian ke layanan Nominatim.
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Layanan pencarian merespons HTTP ${response.status}.`);
    }

    const locations = await response.json();
    if (pencarianIni !== nomorPencarianLokasi) return;

    // Periksa lagi koordinat agar hanya hasil dalam kotak Palembang yang dipakai.
    const palembangLocations = locations.filter((item) => {
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      return Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -3.1162084 &&
        lat <= -2.8545935 &&
        lng >= 104.6137224 &&
        lng <= 104.8606248;
    });

    hasilPencarianLokasi.replaceChildren();
    if (palembangLocations.length === 0) {
      hasilPencarianLokasi.textContent =
        "Lokasi tidak ditemukan di dalam cakupan Palembang.";
      return;
    }

    // Buat satu tombol untuk setiap alamat yang ditemukan.
    palembangLocations.forEach((location) => {
      const tombolLokasi = document.createElement("button");
      tombolLokasi.type = "button";
      tombolLokasi.className = "hasil-lokasi";
      tombolLokasi.textContent = location.display_name;

      tombolLokasi.addEventListener("click", () => {
        const koordinat = L.latLng(Number(location.lat), Number(location.lon));

        // Pusatkan peta, lalu pindahkan atau buat marker ambulans di hasil pilihan.
        map.flyTo(koordinat, 16);
        pilihLokasiAmbulans(
          koordinat,
          `Lokasi dipilih: ${location.display_name}. Tekan tombol cari rute.`
        );

        hasilPencarianLokasi.replaceChildren();
        inputPencarianLokasi.value = location.display_name;
      });

      hasilPencarianLokasi.append(tombolLokasi);
    });
  } catch (error) {
    if (pencarianIni !== nomorPencarianLokasi) return;

    console.error("Pencarian lokasi gagal.", error);
    hasilPencarianLokasi.textContent =
      `Pencarian gagal: ${error.message} Periksa koneksi internet lalu coba lagi.`;
  }
});

const panduanAwal = document.getElementById("panduan-awal");
const sorotanPanduan = panduanAwal.querySelector(".walkthrough-spotlight");
const panahPanduan = panduanAwal.querySelector(".walkthrough-arrow");
const nomorLangkahPanduan = document.getElementById("panduan-langkah");
const judulPanduan = document.getElementById("panduan-judul");
const deskripsiPanduan = document.getElementById("panduan-deskripsi");
const tombolPanduan = document.getElementById("panduan-lanjut");
const tombolLewatiPanduan = document.getElementById("panduan-skip");
let langkahPanduan = 1;

function perbaruiPanduanAwal() {
  if (panduanAwal.hidden) return;

  let langkah;
  if (langkahPanduan === 1) {
    langkah = {
      target: document.getElementById("map"),
      judul: "Tentukan posisi ambulans",
      deskripsi: "Tekan atau klik bagian mana saja pada peta secara bebas untuk menentukan titik awal ambulans.",
      tombol: "Lanjut"
    };
  } else if (langkahPanduan === 2) {
    langkah = {
      target: formPencarianLokasi,
      panahTarget: inputPencarianLokasi,
      judul: "Cari alamat di Palembang",
      deskripsi: "Atau ketik nama jalan atau lokasi di Palembang pada kolom pencarian.",
      tombol: "Lanjut"
    };
  } else {
    langkah = {
      target: tombolCari,
      judul: "Tampilkan rumah sakit terdekat",
      deskripsi: "Tekan Cari Rute Sekarang untuk melihat dua rumah sakit terdekat beserta rutenya.",
      tombol: "Selesai"
    };
  }
  const bounds = langkah.target.getBoundingClientRect();

  panduanAwal.classList.toggle("is-search-step", langkahPanduan === 2);
  panduanAwal.classList.toggle("is-route-step", langkahPanduan === 3);
  nomorLangkahPanduan.textContent = `Langkah ${langkahPanduan} dari 3`;
  judulPanduan.textContent = langkah.judul;
  deskripsiPanduan.textContent = langkah.deskripsi;
  tombolPanduan.textContent = langkah.tombol;
  Object.assign(sorotanPanduan.style, {
    left: `${bounds.left}px`,
    top: `${bounds.top}px`,
    width: `${bounds.width}px`,
    height: `${bounds.height}px`
  });
  panahPanduan.classList.toggle("is-search-step", langkahPanduan === 2);
  panahPanduan.classList.toggle("is-route-step", langkahPanduan === 3);

  if (langkahPanduan === 1) {
    const centerX = bounds.left + bounds.width * 0.72;
    const centerY = bounds.top + bounds.height * 0.42;
    const visibleLeft = Math.max(bounds.left, 32);
    const visibleRight = Math.min(bounds.right, window.innerWidth - 32);
    const visibleTop = Math.max(bounds.top, 32);
    const visibleBottom = Math.min(bounds.bottom, window.innerHeight - 32);

    Object.assign(panahPanduan.style, {
      left: `${visibleRight >= visibleLeft
        ? Math.min(Math.max(centerX, visibleLeft), visibleRight)
        : Math.min(Math.max(centerX, 32), window.innerWidth - 32)}px`,
      top: `${visibleBottom >= visibleTop
        ? Math.min(Math.max(centerY, visibleTop), visibleBottom)
        : Math.min(Math.max(centerY, 32), window.innerHeight - 32)}px`,
      transform: "translate(-50%, -50%)"
    });
  } else if (langkahPanduan === 2) {
    const panahBounds = langkah.panahTarget.getBoundingClientRect();
    Object.assign(panahPanduan.style, {
      left: `${panahBounds.left + panahBounds.width / 2}px`,
      top: `${panahBounds.bottom + 2}px`,
      transform: "translateX(-50%)"
    });
  } else {
    Object.assign(panahPanduan.style, {
      left: `${bounds.left + bounds.width / 2}px`,
      top: `${bounds.top - 56}px`,
      transform: "translateX(-50%)"
    });
  }
}

function lanjutkanPanduanKePencarian() {
  if (panduanAwal.hidden || langkahPanduan !== 1) return;

  langkahPanduan = 2;
  inputPencarianLokasi.focus();
  perbaruiPanduanAwal();
}

function lanjutkanPanduanKeRute() {
  if (panduanAwal.hidden || langkahPanduan !== 2) return;

  langkahPanduan = 3;
  tombolCari.scrollIntoView({ block: "end" });
  tombolCari.focus({ preventScroll: true });
  perbaruiPanduanAwal();
}

tombolPanduan.addEventListener("click", () => {
  if (langkahPanduan === 1) {
    lanjutkanPanduanKePencarian();
    return;
  }

  if (langkahPanduan === 2) {
    lanjutkanPanduanKeRute();
    return;
  }

  tutupPanduan();
});

function tutupPanduan() {
  panduanAwal.hidden = true;
  panduanAwal.setAttribute("aria-hidden", "true");
}

tombolLewatiPanduan.addEventListener("click", tutupPanduan);
tombolCari.addEventListener("click", () => {
  if (!panduanAwal.hidden && langkahPanduan === 3) {
    tutupPanduan();
  }
});
window.addEventListener("resize", perbaruiPanduanAwal);
window.addEventListener("scroll", perbaruiPanduanAwal, true);
panduanAwal.hidden = false;
perbaruiPanduanAwal();

