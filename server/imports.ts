import { parse } from "csv-parse/sync";
import { randomUUID } from "node:crypto";
import { AppError, pool, audit, type DB } from "./db.js";
import { hashToken, reason, type Identity } from "./security.js";
import { instant } from "./time.js";
import { correctSession } from "./attendance.js";

export async function previewImport(input: any) {
  if (!["roster", "attendance"].includes(input.kind))
    throw new AppError("VALIDATION", "Choose roster or attendance.");
  if (typeof input.csv !== "string" || input.csv.length > 1000000)
    throw new AppError("VALIDATION", "Paste a CSV of up to 1 MB.");
  let rows: any[];
  try {
    rows = parse(input.csv, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true,
    });
  } catch {
    throw new AppError(
      "INVALID_CSV",
      "Could not parse CSV. Check headers, quotes and delimiters.",
    );
  }
  if (rows.length > 500)
    throw new AppError("IMPORT_LIMIT", "Import up to 500 rows per batch.");
  const seen = new Set<string>(),
    out = [];
  const intervals = new Map<string, { start: string; end: string }[]>();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i],
      errors: string[] = [];
    const existing = (
      await pool.query(
        "SELECT m.*,u.id AS user_id FROM members m LEFT JOIN users u ON u.member_id=m.id WHERE m.member_code=$1",
        [row.member_code || ""],
      )
    ).rows[0];
    let normalized: any = {};
    if (!row.member_code || row.member_code.length > 40)
      errors.push("member_code is required (max 40 characters).");
    const fingerprint = hashToken(JSON.stringify({ kind: input.kind, row }));
    if (seen.has(input.kind === "roster" ? row.member_code : fingerprint))
      errors.push("Duplicate row in this batch.");
    seen.add(input.kind === "roster" ? row.member_code : fingerprint);
    if (
      (
        await pool.query("SELECT 1 FROM import_rows WHERE fingerprint=$1", [
          fingerprint,
        ])
      ).rowCount
    )
      errors.push("This exact row was already imported.");
    if (input.kind === "roster") {
      if (!row.first_name || !row.last_name)
        errors.push("first_name and last_name are required.");
      if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email))
        errors.push("Invalid email.");
      if (row.email) {
        const other = (
          await pool.query(
            "SELECT member_code FROM members WHERE lower(email)=lower($1) AND member_code<>$2",
            [row.email, row.member_code],
          )
        ).rows[0];
        if (other) errors.push("Email belongs to another member.");
      }
      if (row.kind && !["student", "mentor"].includes(row.kind))
        errors.push("kind must be student or mentor.");
      if (
        existing?.user_id &&
        row.email?.toLowerCase() !== existing.email?.toLowerCase()
      )
        errors.push("Linked account email cannot be changed through import.");
      normalized = {
        memberCode: row.member_code,
        firstName: row.first_name,
        lastName: row.last_name,
        email: row.email?.toLowerCase() || null,
        kind: row.kind || "student",
        subteams: (row.subteams || "").split(";").filter(Boolean),
        season: row.season || existing?.season || "2026–27",
      };
    } else {
      if (!existing)
        errors.push("Unknown member_code. Import the roster first.");
      try {
        const start = instant(
            row.start_at,
            input.timezone || "America/Chicago",
          ),
          end = instant(row.end_at, input.timezone || "America/Chicago");
        if (end <= start || +new Date(end) > Date.now())
          errors.push("Invalid or future interval.");
        if (
          existing &&
          (
            await pool.query(
              "SELECT 1 FROM attendance WHERE member_id=$1 AND state<>'void' AND tstzrange(start_at,end_at,'[)') && tstzrange($2,$3,'[)')",
              [existing.id, start, end],
            )
          ).rowCount
        )
          errors.push("Overlaps existing attendance.");
        const prev = intervals.get(row.member_code) || [];
        if (prev.some((p) => p.start < end && p.end > start))
          errors.push("Overlaps another row in this batch.");
        prev.push({ start, end });
        intervals.set(row.member_code, prev);
        normalized = {
          memberId: existing?.id,
          startAt: start,
          endAt: end,
          category: row.category || "Team work",
        };
      } catch (e) {
        errors.push(e instanceof Error ? e.message : "Invalid time.");
      }
    }
    out.push({
      row: i + 2,
      existingId: existing?.id || null,
      action: existing && input.kind === "roster" ? "update" : "create",
      fingerprint,
      normalized,
      errors,
    });
  }
  return {
    kind: input.kind,
    rows: out,
    valid: out.filter((r) => !r.errors.length).length,
    invalid: out.filter((r) => r.errors.length).length,
    digest: hashToken(JSON.stringify(out)),
  };
}
export async function commitImport(
  db: DB,
  actor: Identity,
  input: any,
  key: string,
) {
  const why = reason(input.reason);
  const preview = await previewImport(input);
  if (input.digest !== preview.digest)
    throw new AppError(
      "CONFLICT",
      "The import changed since preview. Preview it again.",
      409,
    );
  if (preview.invalid)
    throw new AppError(
      "IMPORT_ERRORS",
      "Resolve all row errors before committing.",
    );
  const decisions = input.decisions || {};
  const batch = randomUUID();
  let applied = 0,
    skipped = 0;
  for (const r of preview.rows) {
    const decision = decisions[r.row];
    if (decision === "skip") {
      skipped++;
      continue;
    }
    if (decision !== r.action)
      throw new AppError(
        "DECISION_REQUIRED",
        `Choose ${r.action} or skip for row ${r.row}.`,
      );
    const n = r.normalized;
    if (input.kind === "attendance") {
      await correctSession(db, actor, null, { ...n, reason: why }, key);
    } else if (r.existingId) {
      const before = (
        await db.query("SELECT * FROM members WHERE id=$1 FOR UPDATE", [
          r.existingId,
        ])
      ).rows[0];
      const after = (
        await db.query(
          "UPDATE members SET first_name=$1,last_name=$2,email=$3,kind=$4,subteams=$5,season=$6,version=version+1 WHERE id=$7 RETURNING *",
          [
            n.firstName,
            n.lastName,
            n.email,
            n.kind,
            n.subteams,
            n.season,
            r.existingId,
          ],
        )
      ).rows[0];
      await audit(
        db,
        actor.id,
        "roster-import",
        after.id,
        before,
        after,
        why,
        key,
      );
    } else {
      const m = (
        await db.query(
          "INSERT INTO members(member_code,first_name,last_name,email,kind,subteams,season) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",
          [
            n.memberCode,
            n.firstName,
            n.lastName,
            n.email,
            n.kind,
            n.subteams,
            n.season,
          ],
        )
      ).rows[0];
      await audit(db, actor.id, "roster-import", m.id, null, m, why, key);
    }
    await db.query(
      "INSERT INTO import_rows(fingerprint,batch_id) VALUES($1,$2)",
      [r.fingerprint, batch],
    );
    applied++;
  }
  return { batchId: batch, applied, skipped };
}
