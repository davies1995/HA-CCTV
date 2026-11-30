/**
 * Zones: named collections of physical camera stream groups and/or
 * ungrouped camera entities (site-wide).
 */

/**
 * @typedef {{
 *   id: string,
 *   name: string,
 *   group_ids: string[],
 *   camera_ids: string[],
 * }} CameraZone
 */

/** Soft default; callers pass store/settings value when enforcing. */
export const DEFAULT_MAX_CAMERAS_PER_ZONE = 4;
export const MAX_CAMERAS_PER_ZONE_LIMIT = 4;

/**
 * @param {any} raw
 * @returns {number}
 */
export function normalizeMaxCamerasPerZone(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_MAX_CAMERAS_PER_ZONE;
  return Math.max(1, Math.min(Math.floor(n), MAX_CAMERAS_PER_ZONE_LIMIT));
}

/**
 * Entity ids that belong to any stream group (must not be zone camera_ids).
 * @param {Array<{ members?: string[] }> | null | undefined} groups
 * @returns {Set<string>}
 */
export function groupedCameraIds(groups) {
  const out = new Set();
  for (const g of groups || []) {
    for (const mid of g?.members || []) {
      const id = String(mid || "").trim();
      if (id.startsWith("camera.")) out.add(id);
    }
  }
  return out;
}

/**
 * Total mosaic slots a zone occupies (one per group + one per ungrouped cam).
 * @param {CameraZone | null | undefined} zone
 * @returns {number}
 */
export function zoneSlotCount(zone) {
  if (!zone) return 0;
  return (zone.group_ids || []).length + (zone.camera_ids || []).length;
}

/**
 * @param {any} raw
 * @param {Array<{ id?: string, members?: string[] }> | null | undefined} [groups]
 * @param {number | null | undefined} [maxCameras]
 * @returns {CameraZone[]}
 */
export function normalizeZones(raw, groups = null, maxCameras = null) {
  const validGroups = new Set(
    (groups || []).map((g) => String(g?.id || "")).filter(Boolean)
  );
  const blockedCams = groupedCameraIds(groups);
  const limit = normalizeMaxCamerasPerZone(
    maxCameras == null ? DEFAULT_MAX_CAMERAS_PER_ZONE : maxCameras
  );
  if (!Array.isArray(raw)) return [];
  /** @type {CameraZone[]} */
  const out = [];
  const used = new Set();
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const groupIds = [];
    const cameraIds = [];
    let slots = 0;
    for (const gid of item.group_ids || item.groups || []) {
      if (slots >= limit) break;
      const id = String(gid || "").trim();
      if (!id || groupIds.includes(id)) continue;
      if (validGroups.size && !validGroups.has(id)) continue;
      groupIds.push(id);
      slots += 1;
    }
    for (const cid of item.camera_ids || item.cameras || []) {
      if (slots >= limit) break;
      const id = String(cid || "").trim();
      if (!id.startsWith("camera.") || cameraIds.includes(id)) continue;
      // Streams already in a group are represented by that group only.
      if (blockedCams.has(id)) continue;
      cameraIds.push(id);
      slots += 1;
    }
    const idRaw = String(item.id || "").trim();
    const id =
      idRaw && /^[a-zA-Z0-9._-]+$/.test(idRaw)
        ? idRaw.slice(0, 64)
        : `zone_${String(item.name || "zone")
            .replace(/[^a-zA-Z0-9._-]+/g, "_")
            .slice(0, 40)}`;
    if (used.has(id)) continue;
    used.add(id);
    const name =
      String(item.name || "").trim().slice(0, 64) ||
      id.replace(/^zone_/, "").replace(/_/g, " ") ||
      "Zone";
    out.push({ id, name, group_ids: groupIds, camera_ids: cameraIds });
    if (out.length >= 32) break;
  }
  return out;
}

/**
 * @param {CameraZone[] | null | undefined} zones
 * @param {string} zoneId
 * @returns {CameraZone | null}
 */
export function zoneById(zones, zoneId) {
  const id = String(zoneId || "");
  if (!id) return null;
  return (zones || []).find((z) => z.id === id) || null;
}

/**
 * @param {CameraZone[] | null | undefined} zones
 * @param {string} groupId
 * @returns {CameraZone[]}
 */
export function zonesForGroup(zones, groupId) {
  const gid = String(groupId || "");
  if (!gid) return [];
  return (zones || []).filter((z) => (z.group_ids || []).includes(gid));
}

/**
 * Upsert a zone; group_ids reference groups; camera_ids are ungrouped only.
 * @param {CameraZone[]} zones
 * @param {{ id?: string, name?: string, group_ids?: string[], camera_ids?: string[] }} patch
 * @param {Array<{ id?: string, members?: string[] }> | null} [groups]
 * @param {number | null | undefined} [maxCameras]
 * @returns {CameraZone[]}
 */
export function upsertZone(zones, patch, groups = null, maxCameras = null) {
  const limit = normalizeMaxCamerasPerZone(
    maxCameras == null ? DEFAULT_MAX_CAMERAS_PER_ZONE : maxCameras
  );
  const id =
    String(patch.id || "").trim() ||
    `zone_${String(patch.name || "zone")
      .replace(/[^a-zA-Z0-9._-]+/g, "_")
      .slice(0, 40)}`;
  const name =
    String(patch.name || "").trim().slice(0, 64) ||
    id.replace(/^zone_/, "").replace(/_/g, " ") ||
    "Zone";
  const without = (zones || []).filter((z) => z.id !== id);
  return normalizeZones(
    [
      ...without,
      {
        id,
        name,
        group_ids: patch.group_ids || [],
        camera_ids: patch.camera_ids || [],
      },
    ],
    groups,
    limit
  );
}

/**
 * @param {CameraZone[]} zones
 * @param {string} zoneId
 * @param {Array<{ id?: string, members?: string[] }> | null} [groups]
 * @param {number | null | undefined} [maxCameras]
 * @returns {CameraZone[]}
 */
export function removeZone(zones, zoneId, groups = null, maxCameras = null) {
  const id = String(zoneId || "");
  return normalizeZones(
    (zones || []).filter((z) => z.id !== id),
    groups,
    maxCameras
  );
}
