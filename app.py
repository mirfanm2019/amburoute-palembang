import math

from flask import Flask, jsonify, render_template, send_from_directory
from werkzeug.routing import FloatConverter


class SignedFloatConverter(FloatConverter):
    regex = r"-?\d+(?:\.\d+)?"


app = Flask(__name__)
app.url_map.converters["float"] = SignedFloatConverter

HOSPITALS = [
    {"name": "RSUP Dr. Mohammad Hoesin", "lat": -2.9678, "lng": 104.7502},
    {"name": "RS RK Charitas", "lat": -2.9774, "lng": 104.7523},
    {"name": "RS Siloam Sriwijaya", "lat": -2.9972, "lng": 104.7511},
    {"name": "RSUD Siti Fatimah", "lat": -2.9482931, "lng": 104.7345504},
    {"name": "RS Hermina", "lat": -2.9559237, "lng": 104.74846},
    {"name": "RS PKU Muhammadiyah Plaju", "lat": -3.0003649, "lng": 104.8163221},
]

PALEMBANG_BOUNDS = {
    "south": -3.1162084,
    "north": -2.8545935,
    "west": 104.6137224,
    "east": 104.8606248,
}


def distance_km(lat1, lng1, lat2, lng2):
    """Hitung jarak garis lurus antara dua koordinat dengan rumus Haversine."""
    earth_radius_km = 6371
    lat1, lat2 = math.radians(lat1), math.radians(lat2)
    lat_delta = lat2 - lat1
    lng_delta = math.radians(lng2 - lng1)
    haversine = (
        math.sin(lat_delta / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(lng_delta / 2) ** 2
    )
    return earth_radius_km * 2 * math.atan2(
        math.sqrt(haversine),
        math.sqrt(max(0, 1 - haversine)),
    )


@app.get("/")
def halaman_utama():
    return render_template("index.html")

@app.get("/app.js")
def javascript():
    return send_from_directory(app.template_folder, "app.js")


@app.get("/style.css")
def style_css():
    return send_from_directory(app.template_folder, "style.css")


@app.get("/cari-terdekat/<float:amb_lat>/<float:amb_lng>")
def cari_terdekat(amb_lat, amb_lng):
    if not -90 <= amb_lat <= 90 or not -180 <= amb_lng <= 180:
        return jsonify({"error": "Koordinat ambulans berada di luar rentang yang valid."}), 400

    if not (
        PALEMBANG_BOUNDS["south"] <= amb_lat <= PALEMBANG_BOUNDS["north"]
        and PALEMBANG_BOUNDS["west"] <= amb_lng <= PALEMBANG_BOUNDS["east"]
    ):
        return jsonify({"error": "Pilih lokasi ambulans di dalam area Palembang."}), 400

    results = sorted(
        (
            {
                **hospital,
                "distance_km": distance_km(
                    amb_lat,
                    amb_lng,
                    hospital["lat"],
                    hospital["lng"],
                ),
            }
            for hospital in HOSPITALS
        ),
        key=lambda hospital: hospital["distance_km"],
    )[:2]

    return jsonify({"results": results})



if __name__=="__main__":
    app.run(debug=True)



