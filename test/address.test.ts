import assert from 'node:assert/strict';
import type { NetworkInterfaceInfo } from 'node:os';
import { test } from 'node:test';
import { wifiAddress } from '../server/app.ts';

const card = (address: string, mac = '02:00:00:00:00:01'): NetworkInterfaceInfo[] => [
  { address, mac, family: 'IPv4', internal: false, netmask: '255.255.0.0', cidr: `${address}/16` },
];
const TUNNEL = '00:00:00:00:00:00';

test('the QR leads to the Wi-Fi, even when a VPN is listed before it', () => {
  const wifi = card('10.10.0.5');
  assert.equal(wifiAddress({ 'PIA OpenVPN WinTUN Adapter': card('10.181.0.9', TUNNEL), 'Wi-Fi 2': wifi }), '10.10.0.5');
  assert.equal(wifiAddress({ 'Some Tunnel': card('192.168.99.2', TUNNEL), 'Wi-Fi': wifi }), '10.10.0.5', 'known by its missing hardware address');
  assert.equal(wifiAddress({ 'OpenVPN TAP-Windows6': card('10.8.0.6'), 'Wi-Fi': wifi }), '10.10.0.5', 'known by its name');
});

test('without any Wi-Fi the laptop still gives the one address it has', () => {
  assert.equal(wifiAddress({ tun0: card('10.8.0.6', TUNNEL) }), '10.8.0.6');
  assert.equal(wifiAddress({}), null);
});
