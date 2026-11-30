import { readFile } from "node:fs/promises";
import pg from "pg";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { defaultCriteria } from "../src/domain/patrimony.js";
import { realChurches } from "../data/real-churches.js";

if (!process.env.DATABASE_URL) throw new Error("Falta DATABASE_URL");
const hosted = process.env.NODE_ENV === "production";
const coordinatorHash = process.env.ECCLESIA_DEMO_COORDINATOR_HASH;
if (hosted && !/^\$2[ab]\$12\$[./A-Za-z0-9]{53}$/.test(coordinatorHash || "")) {
  throw new Error("La demo alojada requiere un hash bcrypt exclusivo para Coordinación");
}
const geo = JSON.parse(await readFile("data/inegi-geo.json", "utf8"));
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const query = (text, params = []) => client.query(text, params);

async function completeHostedTithes() {
  const result = await query(
    `WITH demo_churches AS (
      SELECT DISTINCT ON (c.id) c.id, c.timezone, ms.id AS schedule_id, ms.priest_id, ms.local_time
      FROM churches c
      JOIN mass_schedules ms ON ms.church_id = c.id AND ms.active AND ms.weekday = 0
      JOIN priests p ON p.id = ms.priest_id AND p.name LIKE 'Sacerdote ficticio %'
      WHERE c.maps_query = ANY($1::text[])
        AND NOT EXISTS (SELECT 1 FROM tithes t WHERE t.church_id = c.id)
      ORDER BY c.id, ms.local_time, ms.id
    ), demo_treasurer AS (
      SELECT id FROM users WHERE email = $2 AND role = 'tesorero'
    ), new_celebrations AS (
      INSERT INTO celebrations (church_id, schedule_id, local_date, starts_at, planned_priest_id, actual_priest_id)
      SELECT c.id, c.schedule_id, $3::date, ($3::date + c.local_time) AT TIME ZONE c.timezone,
        c.priest_id, c.priest_id
      FROM demo_churches c CROSS JOIN demo_treasurer
      ON CONFLICT (schedule_id, local_date) DO NOTHING
      RETURNING id, church_id
    )
    INSERT INTO tithes (celebration_id, church_id, amount_cents, captured_by)
    SELECT c.id, c.church_id, 10000 + (c.church_id % 13) * 125, u.id
    FROM new_celebrations c CROSS JOIN demo_treasurer u`,
    [realChurches.map((church) => church.mapsQuery), "tesorero@ecclesia.test", "2026-10-25"]
  );
  if (result.rowCount) console.log(`Diezmos ficticios agregados a ${result.rowCount} templos de la demo`);
}

try {
  await query("BEGIN");
  if (hosted) {
    await query("SELECT pg_advisory_xact_lock(264118756)");
    if ((await query("SELECT 1 FROM churches LIMIT 1")).rowCount) {
      await completeHostedTithes();
      await query("COMMIT");
      await client.end();
      process.exit(0);
    }
  }
  for (const state of geo.states)
    await query("INSERT INTO states(code,name) VALUES($1,$2) ON CONFLICT(code) DO UPDATE SET name=EXCLUDED.name", [
      state.code,
      state.name
    ]);
  for (const municipality of geo.municipalities)
    await query(
      "INSERT INTO municipalities(code,state_code,name) VALUES($1,$2,$3) ON CONFLICT(code) DO UPDATE SET name=EXCLUDED.name",
      [municipality.code, municipality.stateCode, municipality.name]
    );
  for (const locality of geo.localities)
    await query(
      "INSERT INTO localities(code,municipality_code,name) VALUES($1,$2,$3) ON CONFLICT(code) DO UPDATE SET name=EXCLUDED.name",
      [locality.code, locality.municipalityCode, locality.name]
    );
  if (Number((await query("SELECT count(*) AS total FROM churches")).rows[0].total) > 0) {
    let replaced = 0;
    for (let index = 0; index < realChurches.length; index++) {
      const church = realChurches[index];
      const demoCapacity = 200 + (index % 9) * 50;
      const locality = geo.localities.find((item) => item.code === church.localityCode);
      const municipality = geo.municipalities.find((item) => item.code === locality.municipalityCode);
      const result = await query(
        `UPDATE churches SET name=$2,type=$3,state_code=$4,municipality_code=$5,locality_code=$6,
        address=$7,capacity=COALESCE(capacity,$8),
        capacity_is_demo=CASE WHEN capacity IS NULL THEN true ELSE capacity_is_demo END,
        construction_year=COALESCE(construction_year,$9),phone=COALESCE(phone,$10),email=COALESCE(email,$11),
        maps_query=$12,source_url=$13,updated_at=now()
        WHERE (name=$1 OR name=$14 OR name=$2) AND (source_url IS NOT NULL OR name=$1)`,
        [
          `Iglesia de muestra ${String(index + 1).padStart(2, "0")}`,
          church.name,
          church.type,
          municipality.stateCode,
          municipality.code,
          locality.code,
          church.address,
          demoCapacity,
          church.constructionYear ?? null,
          church.phone ?? null,
          church.email ?? null,
          church.mapsQuery,
          church.sourceUrl,
          church.legacyName ?? church.name
        ]
      );
      replaced += result.rowCount;
    }
    await query("COMMIT");
    console.log(`Catálogo académico sincronizado; ${replaced} templos con fuente y capacidad de demostración`);
    process.exit(0);
  }

  await query("INSERT INTO heritage_criteria(version,reference_year,config,active) VALUES($1,$2,$3,true)", [
    "caso-2026",
    2026,
    JSON.stringify(defaultCriteria)
  ]);
  const users = [];
  for (const [name, email, role, password] of [
    ["Coordinación de prueba", "coordinacion@ecclesia.test", "coordinacion", "CoordDemo123!"],
    ["Administración de prueba", "administrador@ecclesia.test", "administrador_iglesia", "AdminDemo123!"],
    ["Tesorería de prueba", "tesorero@ecclesia.test", "tesorero", "TesoroDemo123!"]
  ]) {
    const result = await query("INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,$4) RETURNING id", [
      name,
      email,
      hosted && role === "coordinacion"
        ? coordinatorHash
        : await bcrypt.hash(hosted ? randomBytes(32).toString("hex") : password, 12),
      role
    ]);
    users.push(Number(result.rows[0].id));
  }

  const churchIds = [];
  for (let index = 0; index < realChurches.length; index++) {
    const church = realChurches[index];
    const locality = geo.localities.find((item) => item.code === church.localityCode);
    const municipality = geo.municipalities.find((item) => item.code === locality.municipalityCode);
    const result = await query(
      `INSERT INTO churches(name,type,state_code,municipality_code,locality_code,address,capacity,capacity_is_demo,
      construction_year,phone,email,timezone,maps_query,source_url)
      VALUES($1,$2,$3,$4,$5,$6,$7,true,$8,$9,$10,$11,$12,$13) RETURNING id`,
      [
        church.name,
        church.type,
        municipality.stateCode,
        municipality.code,
        locality.code,
        church.address,
        200 + (index % 9) * 50,
        church.constructionYear ?? null,
        church.phone ?? null,
        church.email ?? null,
        "America/Mexico_City",
        church.mapsQuery,
        church.sourceUrl
      ]
    );
    const churchId = Number(result.rows[0].id);
    churchIds.push(churchId);
    await query("INSERT INTO user_churches(user_id,church_id) VALUES($1,$2),($3,$2)", [users[1], churchId, users[2]]);
    for (const [name, type, year, material] of [
      [`Imagen de muestra ${index + 1}`, "imagen", 1700 + (index % 8) * 10, "madera"],
      [`Retablo de muestra ${index + 1}`, "retablo", 1780 + (index % 6) * 20, "madera"],
      [`Cáliz de muestra ${index + 1}`, "orfebreria", 1880 + (index % 5) * 15, "metal"]
    ])
      await query(
        `INSERT INTO heritage_objects(church_id,name,type,year_built,material,conservation,location_in_church,inah_catalogued)
      VALUES($1,$2,$3,$4,$5,'bueno','interior',false)`,
        [churchId, name, type, year, material]
      );
    for (const service of ["Bautizo", "Primera comunión", "Confirmación", "Matrimonio"])
      await query(
        `INSERT INTO services(church_id,name,requirements,duration_minutes,appointment_required,price_kind,price_cents,schedule_text)
      VALUES($1,$2,'Consultar con la oficina; dato ficticio',60,true,'fijo',$3,'Sábados 10:00; dato ficticio')`,
        [churchId, service, 50000 + index * 100]
      );
    for (const talk of ["Pláticas prebautismales", "Catecismo"])
      await query(
        `INSERT INTO talks(church_id,type,weekdays,local_time,sessions,price_cents,capacity,place,instructor)
      VALUES($1,$2,ARRAY[6], '09:00', 4, 0, 25, 'Salón ficticio', 'Instructor ficticio')`,
        [churchId, talk]
      );
    for (const space of ["cripta", "nicho", "columbario", "osario"])
      await query("INSERT INTO space_types(church_id,type) VALUES($1,$2)", [churchId, space]);
  }

  const priestIds = [];
  for (let index = 0; index < 15; index++)
    priestIds.push(
      Number(
        (await query("INSERT INTO priests(name) VALUES($1) RETURNING id", [`Sacerdote ficticio ${index + 1}`])).rows[0]
          .id
      )
    );
  const scheduleIds = [];
  for (let index = 0; index < churchIds.length; index++) {
    const priestId = priestIds[index % priestIds.length];
    await query("INSERT INTO priest_churches(priest_id,church_id) VALUES($1,$2)", [priestId, churchIds[index]]);
    for (let weekday = 0; weekday < 7; weekday++) {
      const hour = 7 + Math.floor(index / 15) * 3;
      const localTime = `${String(hour).padStart(2, "0")}:00`;
      const result = await query(
        `INSERT INTO mass_schedules(church_id,priest_id,weekday,local_time,kind,language)
        VALUES($1,$2,$3,$4,$5,'español') RETURNING id`,
        [churchIds[index], priestId, weekday, localTime, weekday === 0 ? "dominical" : "diaria"]
      );
      if (index < 6)
        scheduleIds.push({ id: Number(result.rows[0].id), churchId: churchIds[index], priestId, weekday, hour });
    }
  }

  const now = new Date("2026-10-30T12:00:00Z");
  for (const schedule of scheduleIds) {
    for (let daysBack = 1; daysBack <= 28; daysBack++) {
      const date = new Date(now.getTime() - daysBack * 86400000);
      if (date.getUTCDay() !== schedule.weekday) continue;
      const localDate = date.toISOString().slice(0, 10);
      const startsAt = `${localDate}T${String(schedule.hour).padStart(2, "0")}:00:00-06:00`;
      const celebration = await query(
        `INSERT INTO celebrations(church_id,schedule_id,local_date,starts_at,planned_priest_id,actual_priest_id)
        VALUES($1,$2,$3,$4,$5,$5) RETURNING id`,
        [schedule.churchId, schedule.id, localDate, startsAt, schedule.priestId]
      );
      await query("INSERT INTO tithes(celebration_id,church_id,amount_cents,captured_by) VALUES($1,$2,$3,$4)", [
        celebration.rows[0].id,
        schedule.churchId,
        10000 + daysBack * 25,
        users[2]
      ]);
    }
  }

  if (hosted) await completeHostedTithes();

  const statuses = [
    "solicitada",
    "en_revision",
    "cotizada",
    "sin_disponibilidad",
    "aceptada",
    "rechazada",
    "vencida",
    "cancelada"
  ];
  for (let index = 0; index < 12; index++) {
    const status = statuses[index % statuses.length],
      churchId = churchIds[index];
    const type = await query("SELECT id FROM space_types WHERE church_id=$1 AND type='nicho'", [churchId]);
    const issued = new Date("2026-10-01T12:00:00Z");
    await query(
      `INSERT INTO space_requests(church_id,space_type_id,folio,access_key_hash,applicant_name,applicant_email,status,quote_cents,quote_conditions,quote_issued_at,quote_expires_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        churchId,
        type.rows[0].id,
        `EC-2026-${String(index + 1).padStart(4, "0")}`,
        await bcrypt.hash(`clave-demo-${index + 1}`, 10),
        `Solicitante ficticio ${index + 1}`,
        `solicitante${index + 1}@example.test`,
        status,
        ["cotizada", "aceptada", "rechazada", "vencida"].includes(status) ? 350000 : null,
        status === "cotizada" ? "Condiciones ficticias" : null,
        ["cotizada", "aceptada", "rechazada", "vencida"].includes(status) ? issued : null,
        ["cotizada", "aceptada", "rechazada", "vencida"].includes(status)
          ? new Date(issued.getTime() + 15 * 86400000)
          : null
      ]
    );
  }
  await query("COMMIT");
  console.log(
    `Seeds: ${geo.states.length} entidades, ${geo.municipalities.length} municipios, ${realChurches.length} iglesias reales con datos operativos simulados, 120 objetos ficticios, 15 sacerdotes ficticios y 12 solicitudes ficticias`
  );
} catch (error) {
  await query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}
