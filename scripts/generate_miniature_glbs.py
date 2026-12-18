#!/usr/bin/env python3
"""
Generates 4 valid glTF 2.0 binary (.glb) low-poly 3D miniature meshes (< 300 tris each)
optimized for Meta Quest 3 `Graphics.RenderMeshInstanced` 90 Hz rendering in Ordinal:
  - Assets/Models/Miniatures/soldier.glb
  - Assets/Models/Miniatures/crew_weapon.glb
  - Assets/Models/Miniatures/armored_vehicle.glb
  - Assets/Models/Miniatures/strategic_unit_block.glb
"""

import json
import math
import os
import struct


class MeshBuilder:
    def __init__(self):
        self.positions = []
        self.normals = []
        self.indices = []

    def add_quad(self, p0, p1, p2, p3):
        ux, uy, uz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
        vx, vy, vz = p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]
        nx = uy * vz - uz * vy
        ny = uz * vx - ux * vz
        nz = ux * vy - uy * vx
        length = max(1e-8, math.sqrt(nx * nx + ny * ny + nz * nz))
        n = (nx / length, ny / length, nz / length)

        base = len(self.positions)
        for p in (p0, p1, p2, p3):
            self.positions.append(p)
            self.normals.append(n)
        self.indices.extend([base, base + 1, base + 2, base, base + 2, base + 3])

    def add_box(self, cx, cy, cz, sx, sy, sz, pitch_deg=0.0):
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        rad = math.radians(pitch_deg)
        c, s = math.cos(rad), math.sin(rad)

        def xform(lx, ly, lz):
            ry = ly * c - lz * s
            rz = ly * s + lz * c
            return (cx + lx, cy + ry, cz + rz)

        corners = [
            xform(-hx, -hy, -hz),  # 0
            xform(hx, -hy, -hz),   # 1
            xform(hx, hy, -hz),    # 2
            xform(-hx, hy, -hz),   # 3
            xform(-hx, -hy, hz),   # 4
            xform(hx, -hy, hz),    # 5
            xform(hx, hy, hz),     # 6
            xform(-hx, hy, hz),    # 7
        ]
        # +Z, -Z, +X, -X, +Y, -Y
        self.add_quad(corners[4], corners[5], corners[6], corners[7])
        self.add_quad(corners[1], corners[0], corners[3], corners[2])
        self.add_quad(corners[5], corners[1], corners[2], corners[6])
        self.add_quad(corners[0], corners[4], corners[7], corners[3])
        self.add_quad(corners[7], corners[6], corners[2], corners[3])
        self.add_quad(corners[0], corners[1], corners[5], corners[4])

    def to_glb(self, name: str) -> bytes:
        pos_bin = bytearray()
        norm_bin = bytearray()
        idx_bin = bytearray()

        min_p = [1e9, 1e9, 1e9]
        max_p = [-1e9, -1e9, -1e9]

        for p in self.positions:
            pos_bin.extend(struct.pack("<fff", *p))
            for axis in range(3):
                min_p[axis] = min(min_p[axis], p[axis])
                max_p[axis] = max(max_p[axis], p[axis])

        for n in self.normals:
            norm_bin.extend(struct.pack("<fff", *n))

        for i in self.indices:
            idx_bin.extend(struct.pack("<H", i))
        while len(idx_bin) % 4 != 0:
            idx_bin.append(0)

        bin_chunk = bytes(pos_bin + norm_bin + idx_bin)
        pos_len = len(pos_bin)
        norm_len = len(norm_bin)
        idx_byte_len = len(self.indices) * 2

        gltf = {
            "asset": {"version": "2.0", "generator": "Ordinal-Miniature-Generator"},
            "scene": 0,
            "scenes": [{"nodes": [0]}],
            "nodes": [{"name": name, "mesh": 0}],
            "meshes": [
                {
                    "name": name,
                    "primitives": [
                        {
                            "attributes": {"POSITION": 0, "NORMAL": 1},
                            "indices": 2,
                            "mode": 4,
                        }
                    ],
                }
            ],
            "buffers": [{"byteLength": len(bin_chunk)}],
            "bufferViews": [
                {"buffer": 0, "byteOffset": 0, "byteLength": pos_len, "target": 34962},
                {"buffer": 0, "byteOffset": pos_len, "byteLength": norm_len, "target": 34962},
                {"buffer": 0, "byteOffset": pos_len + norm_len, "byteLength": idx_byte_len, "target": 34963},
            ],
            "accessors": [
                {
                    "bufferView": 0,
                    "componentType": 5126,
                    "count": len(self.positions),
                    "type": "VEC3",
                    "min": min_p,
                    "max": max_p,
                },
                {
                    "bufferView": 1,
                    "componentType": 5126,
                    "count": len(self.normals),
                    "type": "VEC3",
                },
                {
                    "bufferView": 2,
                    "componentType": 5123,
                    "count": len(self.indices),
                    "type": "SCALAR",
                },
            ],
        }

        json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
        while len(json_bytes) % 4 != 0:
            json_bytes += b" "

        total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_chunk)
        out = bytearray()
        out.extend(struct.pack("<III", 0x46546C67, 2, total_len))  # 'glTF', v2
        out.extend(struct.pack("<II", len(json_bytes), 0x4E4F534A))  # JSON
        out.extend(json_bytes)
        out.extend(struct.pack("<II", len(bin_chunk), 0x004E4942))  # BIN
        out.extend(bin_chunk)
        return bytes(out)


def build_soldier() -> bytes:
    m = MeshBuilder()
    m.add_box(0.0, 0.04, 0.0, 0.36, 0.08, 0.36)      # Base stand disc
    m.add_box(-0.09, 0.28, 0.0, 0.11, 0.40, 0.12)    # Left leg
    m.add_box(0.09, 0.28, 0.02, 0.11, 0.40, 0.12)    # Right leg
    m.add_box(0.0, 0.62, 0.0, 0.30, 0.34, 0.18)      # Armored vest torso
    m.add_box(0.0, 0.64, -0.13, 0.22, 0.26, 0.10)    # Tactical pack
    m.add_box(0.0, 0.90, 0.02, 0.18, 0.18, 0.19)     # Ballistic helmet head
    m.add_box(0.14, 0.66, 0.26, 0.06, 0.08, 0.52)    # Rifle pointing +Z
    return m.to_glb("MiniatureSoldier")


def build_crew_weapon() -> bytes:
    m = MeshBuilder()
    m.add_box(0.0, 0.04, 0.0, 0.65, 0.08, 0.65)                 # Emplacement base
    m.add_box(-0.20, 0.22, -0.18, 0.07, 0.36, 0.07, 22.0)       # Tripod rear-left
    m.add_box(0.20, 0.22, -0.18, 0.07, 0.36, 0.07, 22.0)        # Tripod rear-right
    m.add_box(0.0, 0.22, 0.20, 0.07, 0.36, 0.07, -22.0)         # Tripod front
    m.add_box(0.0, 0.48, 0.08, 0.16, 0.16, 0.72, -28.0)         # Mortar / ATGM launch tube
    return m.to_glb("MiniatureCrewWeapon")


def build_armored_vehicle() -> bytes:
    m = MeshBuilder()
    m.add_box(-0.34, 0.16, 0.0, 0.16, 0.26, 1.04)    # Left track pod
    m.add_box(0.34, 0.16, 0.0, 0.16, 0.26, 1.04)     # Right track pod
    m.add_box(0.0, 0.24, 0.0, 0.56, 0.24, 0.98)      # Main armored hull
    m.add_box(0.0, 0.44, -0.05, 0.42, 0.18, 0.52)    # Low-profile turret
    m.add_box(0.0, 0.45, 0.48, 0.07, 0.07, 0.68)     # Main 120mm / 30mm cannon barrel (+Z)
    return m.to_glb("MiniatureArmoredVehicle")


def build_strategic_block() -> bytes:
    m = MeshBuilder()
    m.add_box(0.0, 0.14, 0.0, 0.90, 0.28, 0.62)      # NATO echelon tactical block base
    m.add_box(0.0, 0.34, 0.04, 0.52, 0.14, 0.36)     # Command superstructure
    return m.to_glb("StrategicUnitBlock")


def main():
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_dir = os.path.join(repo_root, "Assets", "Models", "Miniatures")
    os.makedirs(out_dir, exist_ok=True)
    assets = {
        "soldier.glb": build_soldier(),
        "crew_weapon.glb": build_crew_weapon(),
        "armored_vehicle.glb": build_armored_vehicle(),
        "strategic_unit_block.glb": build_strategic_block(),
    }
    for fname, data in assets.items():
        path = os.path.join(out_dir, fname)
        with open(path, "wb") as f:
            f.write(data)
        print(f"Generated {path} ({len(data)} bytes)")


if __name__ == "__main__":
    main()
