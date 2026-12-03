import { hash } from "./security";
export const loginWindowMs = 15 * 60 * 1000;
export const accountLoginKey = (username: string) =>
  hash("user:" + username.trim().toLowerCase());
export const legacyLoginKey = (ip: string | undefined, username: string) =>
  hash(ip + ":" + username.trim().toLowerCase());
export const networkLoginKey = (ip: string | undefined) => hash("ip:" + ip);
