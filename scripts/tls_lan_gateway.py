#!/usr/bin/env python3
"""
Transparent raw TCP/TLS 1.3 LAN Gateway for Meta Quest 3 Wireless WebXR (`immersive-ar`) & Web Speech.
Terminates HTTPS/WSS on `0.0.0.0:8443` and forwards raw byte streams (HTTP/1.1 + WebSocket upgrades)
to `cardinal-server` (`127.0.0.1:8080`) with zero external dependencies.
"""

import asyncio
import os
import ssl
import subprocess
import sys


def ensure_self_signed_cert(cert_dir: str, lan_ip: str):
    os.makedirs(cert_dir, exist_ok=True)
    cert_path = os.path.join(cert_dir, "cert.pem")
    key_path = os.path.join(cert_dir, "key.pem")
    if os.path.exists(cert_path) and os.path.exists(key_path):
        return cert_path, key_path

    san = f"DNS:localhost,IP:127.0.0.1,IP:{lan_ip}" if lan_ip and lan_ip != "127.0.0.1" else "DNS:localhost,IP:127.0.0.1"
    subprocess.run(
        [
            "openssl",
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-keyout",
            key_path,
            "-out",
            cert_path,
            "-days",
            "825",
            "-subj",
            "/CN=Ordinal-Quest3-TOC",
            "-addext",
            f"subjectAltName={san}",
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return cert_path, key_path


async def pipe_stream(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
    try:
        while True:
            chunk = await reader.read(65536)
            if not chunk:
                break
            writer.write(chunk)
            await writer.drain()
    except Exception:
        pass
    finally:
        try:
            writer.close()
        except Exception:
            pass


async def handle_tls_client(
    client_reader: asyncio.StreamReader,
    client_writer: asyncio.StreamWriter,
    upstream_host: str,
    upstream_port: int,
):
    try:
        up_reader, up_writer = await asyncio.open_connection(upstream_host, upstream_port)
    except Exception:
        client_writer.close()
        return

    await asyncio.gather(
        pipe_stream(client_reader, up_writer),
        pipe_stream(up_reader, client_writer),
    )


async def run_gateway(tls_port: int, upstream_host: str, upstream_port: int, cert_dir: str, lan_ip: str):
    cert_path, key_path = ensure_self_signed_cert(cert_dir, lan_ip)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(certfile=cert_path, keyfile=key_path)

    server = await asyncio.start_server(
        lambda r, w: handle_tls_client(r, w, upstream_host, upstream_port),
        host="0.0.0.0",
        port=tls_port,
        ssl=ctx,
    )
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    tls_port = int(sys.argv[1]) if len(sys.argv) > 1 else 8443
    up_host = sys.argv[2] if len(sys.argv) > 2 else "127.0.0.1"
    up_port = int(sys.argv[3]) if len(sys.argv) > 3 else 8080
    cert_dir = sys.argv[4] if len(sys.argv) > 4 else os.path.join(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")), "data/tls")
    lan_ip = sys.argv[5] if len(sys.argv) > 5 else "127.0.0.1"
    asyncio.run(run_gateway(tls_port, up_host, up_port, cert_dir, lan_ip))
