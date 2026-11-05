import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { LocationOut } from "@/lib/types";

// Mapa (OpenStreetMap) com o marcador do entregador. Sem localização → aviso claro.
export default function MapView({ loc, testid = "map-view" }: { loc: LocationOut | null; testid?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.CircleMarker | null>(null);

  useEffect(() => {
    if (!loc || !box.current) return;
    if (!map.current) {
      map.current = L.map(box.current, { zoomControl: true }).setView([loc.lat, loc.lng], 16);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "© OpenStreetMap",
      }).addTo(map.current);
    }
    const color = loc.origem === "SIMULADO" ? "#f39c12" : "#27ae60";
    if (!marker.current) {
      marker.current = L.circleMarker([loc.lat, loc.lng], { radius: 11, color: "#fff", weight: 3, fillColor: color, fillOpacity: 1 }).addTo(map.current);
    } else {
      marker.current.setLatLng([loc.lat, loc.lng]).setStyle({ fillColor: color });
    }
    marker.current.bindTooltip(loc.origem === "SIMULADO" ? "🏍️ Posição SIMULADA (teste)" : "🏍️ Entregador");
    map.current.panTo([loc.lat, loc.lng]);
  }, [loc]);

  useEffect(
    () => () => {
      map.current?.remove();
      map.current = null;
      marker.current = null;
    },
    [],
  );

  return (
    <div className="map-box" data-testid={testid}>
      {loc ? <div ref={box} style={{ height: "100%" }} /> : <div className="map-empty">📍 Localização do entregador indisponível no momento.</div>}
    </div>
  );
}
