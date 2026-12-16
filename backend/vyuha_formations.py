"""Vyuha formation definitions — proposal-only under Constitution."""

VYUH_FORMATIONS = {
    "chakra_vyuha": {
        "name": "Chakra Vyuha — Perimeter Cyber Defense",
        "purpose": "Multi-tiered sensor grid with honeypot nodes and automated threat traps",
        "color": "#ef4444",
        "collectors": ["flights", "quakes", "sat", "crt"],
    },
    "padma_vyuha": {
        "name": "Padma Vyuha — Deep Entity Resolution",
        "purpose": "Concentric layers of entity deconstruction from a single seed",
        "color": "#a855f7",
        "collectors": ["sherlock", "maigret", "holehe", "phone"],
    },
    "garuda_vyuha": {
        "name": "Garuda Vyuha — Airborne & Signals Recon",
        "purpose": "ADS-B aircraft, vessel AIS, satellite orbital telemetry",
        "color": "#f59e0b",
        "collectors": ["flights", "sat", "gdelt"],
    },
    "suryavyuha": {
        "name": "Suryavyuha — Macro Pattern Recognition",
        "purpose": "Global graph topology, covert clusters, temporal anomalies",
        "color": "#fbbf24",
        "collectors": ["india_breach", "xon"],
    },
    "nakshatra_mandala": {
        "name": "Nakshatra Mandala Vyuha — Satellite & Celestial",
        "purpose": "RF ground stations, spatial coverage, orbital sensor passes",
        "color": "#3b82f6",
        "collectors": ["sat", "crt"],
    },
    "sarvatobhadra": {
        "name": "Sarvatobhadra Vyuha — Omnidirectional Node Defense",
        "purpose": "Total infrastructure immobility, cryptographic sealing",
        "color": "#10b981",
        "collectors": ["gdelt", "wayback"],
    },
    "nyaya_audit": {
        "name": "NYAYA Audit Vyuha — Legal Admissibility Verifier",
        "purpose": "BSA 2023 §61/63/65B evidence verification",
        "color": "#06b6d4",
        "collectors": ["india_breach"],
    },
    "setu_varuna": {
        "name": "SETU-VARUNA Vyuha — Maritime & Port Resiliency",
        "purpose": "Maritime registry, harbor manifests, oceanic transponder telemetry",
        "color": "#0ea5e9",
        "collectors": ["flights", "gdelt"],
    },
    "kautilya_artha": {
        "name": "Kautilya Artha Vyuha — Government Economic Statistics",
        "purpose": "MOSPI esankhyiki datasets, OGD resources, Census, IMD weather — public aggregate government data",
        "color": "#7c3aed",
        "collectors": [
            "government-mospi-list-datasets",
            "government-mospi-get-indicators",
            "government-mospi-get-metadata",
            "government-mospi-get-data",
            "government-ogd-get-resource",
            "government-imd-city-forecast",
            "government-imd-current-wx",
            "government-imd-state-rainfall",
            "government-imd-subdivision-rainfall-forecast",
            "government-census-get-data",
        ],
    },
}

COLLECTOR_NAME_MAP = {
    "sherlock": "Sherlock", "maigret": "Maigret", "holehe": "Holehe",
    "phone": "PhoneInfoga", "flights": "Live: flights over India",
    "quakes": "Live: earthquakes India", "sat": "Live: active satellites",
    "crt": "crt.sh certs", "wayback": "Wayback availability",
    "gdelt": "Live: GDELT India news", "xon": "XposedOrNot breach",
    "india_breach": "India: breach corpus reference",
    # Government data collectors
    "government-mospi-list-datasets": "Government MOSPI: list datasets",
    "government-mospi-get-indicators": "Government MOSPI: get indicators",
    "government-mospi-get-metadata": "Government MOSPI: get metadata",
    "government-mospi-get-data": "Government MOSPI: get data",
    "government-ogd-get-resource": "Government OGD: get resource",
    "government-imd-city-forecast": "Government IMD: city forecast",
    "government-imd-current-wx": "Government IMD: current weather",
    "government-imd-state-rainfall": "Government IMD: state rainfall",
    "government-imd-subdivision-rainfall-forecast": "Government IMD: subdivision rainfall forecast",
    "government-census-get-data": "Government Census: get data",
}
