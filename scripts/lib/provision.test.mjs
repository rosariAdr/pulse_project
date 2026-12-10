// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { parseCsv, parseStaff, toSql, validate } from './provision.mjs'

// Fictional data only (.example addresses), like the rest of the repository.
const HEADER =
  'institution,class,level,student_name,student_email,module_code,module_title,module_language,session_count'
const row = (overrides = {}) => {
  const values = {
    institution: 'IDRAC Toulouse',
    class: 'B1 · Groupe 2',
    level: 'B1',
    student_name: 'Léa Fontaine',
    student_email: 'l.fontaine@idrac.example',
    module_code: 'ST',
    module_title: 'Statistiques commerciales',
    module_language: 'fr',
    session_count: '8',
    ...overrides,
  }
  return HEADER.split(',')
    .map((column) => values[column])
    .join(',')
}
const csv = (...rows) => [HEADER, ...rows].join('\n') + '\n'

describe('parseCsv', () => {
  it('keys each record by the header and keeps the line it starts on', () => {
    const records = parseCsv(csv(row()))
    expect(records).toEqual([
      {
        line: 2,
        institution: 'IDRAC Toulouse',
        class: 'B1 · Groupe 2',
        level: 'B1',
        student_name: 'Léa Fontaine',
        student_email: 'l.fontaine@idrac.example',
        module_code: 'ST',
        module_title: 'Statistiques commerciales',
        module_language: 'fr',
        session_count: '8',
      },
    ])
  })

  it('reads a quoted field that holds a comma', () => {
    const [record] = parseCsv('institution,class\nIDRAC Toulouse,"B1, Groupe 2"\n')
    expect(record.class).toBe('B1, Groupe 2')
  })

  it('turns a doubled quote into one quote', () => {
    const [record] = parseCsv('student_name\n"Léa ""Lou"" Fontaine"\n')
    expect(record.student_name).toBe('Léa "Lou" Fontaine')
  })

  it('keeps a newline inside quotes, and counts it for the next line number', () => {
    const records = parseCsv('institution,class\n"IDRAC\nToulouse",B1\nABS Paris,M2-03\n')
    expect(records.map((r) => r.institution)).toEqual(['IDRAC\nToulouse', 'ABS Paris'])
    expect(records.map((r) => r.line)).toEqual([2, 4])
  })

  it('ignores blank lines, including Windows line endings', () => {
    const records = parseCsv('institution,class\r\n\r\nIDRAC Toulouse,B1\r\n   \r\nABS Paris,M2-03\r\n\r\n')
    expect(records).toEqual([
      { line: 3, institution: 'IDRAC Toulouse', class: 'B1' },
      { line: 5, institution: 'ABS Paris', class: 'M2-03' },
    ])
  })

  it('trims cells and lower-cases the header, so a spreadsheet export reads as typed', () => {
    const [record] = parseCsv(' Institution , CLASS \n  IDRAC Toulouse  ,B1\n')
    expect(record).toEqual({ line: 2, institution: 'IDRAC Toulouse', class: 'B1' })
  })

  it('reads an empty file as no records', () => {
    expect(parseCsv('')).toEqual([])
  })
})

describe('validate', () => {
  it('accepts a well-formed file', () => {
    expect(validate(parseCsv(csv(row(), row({ student_name: 'Yanis Cherif', student_email: 'y.cherif@idrac.example' }))))).toEqual([])
  })

  it('reports a bad email with its line number', () => {
    const problems = validate(parseCsv(csv(row(), row({ student_email: 'y.cherif-at-idrac.example' }))))
    expect(problems).toEqual(['line 3: "y.cherif-at-idrac.example" does not look like an email'])
  })

  it('reports a required value left empty with its line number', () => {
    const problems = validate(parseCsv(csv(row(), row({ student_name: '', student_email: 'y.cherif@idrac.example' }))))
    expect(problems).toEqual(['line 3: student_name is empty'])
  })

  it('reports a required column missing from the header, once, without a complaint per line', () => {
    const text = 'institution,class,student_name,module_code,module_title\nIDRAC Toulouse,B1,Léa Fontaine,ST,Stats\nIDRAC Toulouse,B1,Yanis Cherif,ST,Stats\n'
    expect(validate(parseCsv(text))).toEqual(['the header row is missing column(s): student_email'])
  })

  it('reports the same student twice in a class with both line numbers, whatever the case', () => {
    const problems = validate(
      parseCsv(csv(row(), row({ student_name: 'Yanis Cherif', student_email: 'y.cherif@idrac.example' }), row({ student_email: 'L.Fontaine@idrac.example' }))),
    )
    expect(problems).toEqual(['line 4: L.Fontaine@idrac.example is already in B1 · Groupe 2 (line 2)'])
  })

  it('lets the same student sit in two classes', () => {
    expect(validate(parseCsv(csv(row(), row({ class: 'B1 · Groupe 3' }))))).toEqual([])
  })

  it('refuses a file with no student rows', () => {
    expect(validate(parseCsv(''))).toEqual(['the file has no student rows: a header row, then one row per student'])
    expect(validate(parseCsv(HEADER + '\n'))).toEqual(['the file has no student rows: a header row, then one row per student'])
  })
})

describe('parseStaff', () => {
  it('reads "Full Name <email>"', () => {
    expect(parseStaff(['Adrian Rosari <adrian@pulse.example>'])).toEqual({
      staff: [{ name: 'Adrian Rosari', email: 'adrian@pulse.example' }],
      problems: [],
    })
  })

  it('reads several founders, in order', () => {
    expect(parseStaff(['Adrian Rosari <adrian@pulse.example>', '  Parv Kaur<parv@pulse.example> ']).staff).toEqual([
      { name: 'Adrian Rosari', email: 'adrian@pulse.example' },
      { name: 'Parv Kaur', email: 'parv@pulse.example' },
    ])
  })

  it('takes no founder when none is given', () => {
    expect(parseStaff([])).toEqual({ staff: [], problems: [] })
  })

  it('refuses a value without <…>, naming the argument', () => {
    expect(parseStaff(['adrian@pulse.example'])).toEqual({
      staff: [],
      problems: ['--staff "adrian@pulse.example": write it as "Full Name <email>"'],
    })
  })

  it('refuses a value with no name', () => {
    expect(parseStaff(['<adrian@pulse.example>']).problems).toEqual([
      '--staff "<adrian@pulse.example>": write it as "Full Name <email>"',
    ])
  })

  it('refuses a bad email, naming the argument', () => {
    expect(parseStaff(['Adrian Rosari <adrian-at-pulse.example>']).problems).toEqual([
      '--staff "Adrian Rosari <adrian-at-pulse.example>": "adrian-at-pulse.example" does not look like an email',
    ])
  })

  it('refuses the same email twice, whatever the case', () => {
    expect(parseStaff(['Adrian Rosari <adrian@pulse.example>', 'A. Rosari <Adrian@Pulse.example>']).problems).toEqual([
      '--staff "A. Rosari <Adrian@Pulse.example>": Adrian@Pulse.example is already given (--staff "Adrian Rosari <adrian@pulse.example>")',
    ])
  })
})

describe('toSql', () => {
  const records = parseCsv(csv(row(), row({ class: 'M2-03', institution: 'ABS Paris', student_email: 'l.benali@abs.example', student_name: 'Lina Benali' })))
  const staff = [
    { name: 'Adrian Rosari', email: 'adrian@pulse.example' },
    { name: 'Parv Kaur', email: 'parv@pulse.example' },
  ]
  const STAFF_INSERT = (email, name) =>
    `insert into public.staff_accounts (email, display_name)\nvalues ('${email}', '${name}')\non conflict (email) do nothing;`

  it('creates each founder before the first class, and before the master is looked up', () => {
    const sql = toSql({ records, staff })
    const adrian = sql.indexOf(STAFF_INSERT('adrian@pulse.example', 'Adrian Rosari'))
    const parv = sql.indexOf(STAFF_INSERT('parv@pulse.example', 'Parv Kaur'))
    expect(adrian).toBeGreaterThan(-1)
    expect(parv).toBeGreaterThan(adrian)
    expect(parv).toBeLessThan(sql.indexOf('select id into v_master'))
    expect(parv).toBeLessThan(sql.indexOf('insert into public.classes'))
  })

  it('refuses to run without a master, right after looking for one', () => {
    const sql = toSql({ records, staff: [] })
    const lookup = "  select id into v_master from public.staff_accounts where role = 'master' order by created_at limit 1;\n"
    const guard =
      '  if v_master is null then\n' +
      `    raise exception 'PULSE_NO_MASTER: create the founders'' staff accounts first (--staff "Name <email>")';\n` +
      '  end if;\n'
    expect(sql).toContain(lookup + guard)
    expect(sql.indexOf(guard)).toBeLessThan(sql.indexOf('insert into public.classes'))
  })

  it('writes no staff insert when no founder is given', () => {
    expect(toSql({ records, staff: [] })).not.toContain('insert into public.staff_accounts')
  })

  it("escapes an apostrophe in a founder's or a student's name", () => {
    const sql = toSql({
      records: parseCsv(csv(row({ student_name: "Siobhan O'Brien" }))),
      staff: [{ name: "Pat O'Brien", email: 'pat@pulse.example' }],
    })
    expect(sql).toContain("values ('pat@pulse.example', 'Pat O''Brien')")
    expect(sql).toContain("'Siobhan O''Brien'")
    expect(sql).not.toMatch(/[^']O'B/)
  })

  it('wraps everything in one transaction', () => {
    const statements = toSql({ records, staff })
      .split('\n')
      .filter((line) => line.trim() !== '' && !line.startsWith('--'))
    expect(statements[0]).toBe('begin;')
    expect(statements.at(-1)).toBe('commit;')
  })

  it('still provisions the classes, profiles and modules', () => {
    const sql = toSql({ records, staff })
    expect(sql).toContain("values ('B1 · Groupe 2', 'IDRAC Toulouse', 'B1', v_master)")
    expect(sql).toContain("values (v_class_2, 'Lina Benali', 'l.benali@abs.example')")
    expect(sql).toContain("values ('ST', 'Statistiques commerciales', 'fr', 8, v_master)")
    expect(sql).toContain('values (v_class_1, v_module_1) on conflict do nothing;')
    expect(sql).toContain('values (v_class_2, v_module_1) on conflict do nothing;')
  })
})

// PU-03: the runbook's remedy on the day is "fix the CSV, regenerate the SQL,
// run it". Running it a second time must find what the first run created and
// add only what is missing — never a second class or a second module.
describe('toSql, run again on the same project', () => {
  const records = parseCsv(
    csv(
      row(),
      row({ student_name: 'Yanis Cherif', student_email: 'y.cherif@idrac.example' }),
      row({ class: 'M2-03', institution: 'ABS Paris', student_email: 'l.benali@abs.example', student_name: 'Lina Benali' }),
    ),
  )
  const staff = [{ name: 'Adrian Rosari', email: 'adrian@pulse.example' }]

  // Every insert in the generated SQL, as one line each, with whether it runs
  // only after a lookup found nothing (inside `when no_data_found then`).
  const inserts = (sql) => {
    const found = []
    let onlyWhenMissing = false
    let statement = null
    for (const line of sql.split('\n')) {
      const text = line.trim()
      if (text === 'when no_data_found then') onlyWhenMissing = true
      else if (/^when .* then$/.test(text) || text === 'end;' || text === 'exception') onlyWhenMissing = false
      if (statement === null && text.startsWith('insert into ')) statement = { text: '', onlyWhenMissing }
      if (statement !== null) {
        statement.text += (statement.text ? ' ' : '') + text
        if (text.endsWith(';')) {
          found.push(statement)
          statement = null
        }
      }
    }
    return found
  }
  const runsTwice = (sql) =>
    inserts(sql)
      .filter((s) => !s.onlyWhenMissing && !/ on conflict( \([^)]*\))? do nothing;$/.test(s.text))
      .map((s) => s.text)

  it('has no insert that a second run would repeat', () => {
    const sql = toSql({ records, staff })
    // A sanity check that the helper sees the inserts at all, so the empty
    // list below cannot pass on a parser that finds nothing.
    expect(inserts(sql).map((s) => s.text.split(' (')[0])).toEqual([
      'insert into public.staff_accounts',
      'insert into public.classes',
      'insert into public.student_profiles',
      'insert into public.student_profiles',
      'insert into public.classes',
      'insert into public.student_profiles',
      'insert into public.modules',
      'insert into public.class_modules',
      'insert into public.class_modules',
    ])
    expect(runsTwice(sql)).toEqual([])
  })

  it('looks the class up by institution and name, and creates it only when none matches', () => {
    expect(toSql({ records, staff })).toContain(
      '  begin\n' +
        '    select id into strict v_class_1 from public.classes\n' +
        "    where institution = 'IDRAC Toulouse' and name = 'B1 · Groupe 2';\n" +
        '  exception\n' +
        '    when no_data_found then\n' +
        '      insert into public.classes (name, institution, level, created_by)\n' +
        "      values ('B1 · Groupe 2', 'IDRAC Toulouse', 'B1', v_master)\n" +
        '      returning id into v_class_1;\n',
    )
  })

  it('looks the module up by code, and creates it only when none matches', () => {
    expect(toSql({ records, staff })).toContain(
      '  begin\n' +
        '    select id into strict v_module_1 from public.modules\n' +
        "    where code = 'ST';\n" +
        '  exception\n' +
        '    when no_data_found then\n' +
        '      insert into public.modules (code, title, language, session_count, created_by)\n' +
        "      values ('ST', 'Statistiques commerciales', 'fr', 8, v_master)\n" +
        '      returning id into v_module_1;\n',
    )
  })

  it('stops, rather than picking one, when several classes or modules already match', () => {
    const sql = toSql({ records, staff })
    expect(sql).toContain(
      '    when too_many_rows then\n' +
        `      raise exception using message = 'PULSE_DUPLICATE_CLASS: more than one class is called "B1 · Groupe 2" at IDRAC Toulouse. Nothing was provisioned; see docs/provisioning.md.';\n` +
        '  end;\n',
    )
    expect(sql).toContain(
      '    when too_many_rows then\n' +
        `      raise exception using message = 'PULSE_DUPLICATE_MODULE: more than one module has the code "ST". Nothing was provisioned; see docs/provisioning.md.';\n` +
        '  end;\n',
    )
  })

  it('escapes an apostrophe in the class, institution and module it looks for', () => {
    const sql = toSql({
      records: parseCsv(csv(row({ institution: "Lycée d'Arsonval", class: "Groupe d'été", module_code: "ST'2" }))),
      staff,
    })
    expect(sql).toContain("where institution = 'Lycée d''Arsonval' and name = 'Groupe d''été';")
    expect(sql).toContain("where code = 'ST''2';")
    expect(sql).toContain(`'PULSE_DUPLICATE_CLASS: more than one class is called "Groupe d''été" at Lycée d''Arsonval.`)
    // Outside the `--` comments, which name the class as typed, no apostrophe is left alone.
    const code = sql
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n')
    expect(code).not.toMatch(/[^']d'(A|é)/)
    expect(code).not.toMatch(/ST'2/)
  })

  it('still adds the missing profiles and links to the class and module it found', () => {
    const sql = toSql({ records, staff })
    expect(sql).toContain("values (v_class_1, 'Yanis Cherif', 'y.cherif@idrac.example')\n  on conflict (class_id, email) do nothing;")
    expect(sql).toContain('values (v_class_2, v_module_1) on conflict do nothing;')
  })
})

describe('provisioning refuses what would break its SQL', () => {
  it('refuses a cell with a line break, which would leave the SQL comment it is copied into', () => {
    const records = parseCsv(`${HEADER}\n"IDRAC\nToulouse",B1,,Léa Fontaine,l.fontaine@idrac.example,ST,Stats,,`)
    expect(validate(records)).toContain('line 2: institution holds a line break — keep each cell on one line')
  })

  it('refuses a "$", which would end the SQL block early', () => {
    const records = parseCsv(`${HEADER}\nIDRAC,B1,,Jo$$ie,j.ie@idrac.example,ST,Stats,,`)
    expect(validate(records)).toContain('line 2: student_name holds "$", which the generated SQL cannot carry')
  })

  it('refuses text garbled by a file that is not UTF-8', () => {
    const records = parseCsv(`${HEADER}\nIDRAC,B1,,L\uFFFDa Fontaine,l.fontaine@idrac.example,ST,Stats,,`)
    expect(validate(records)).toContain(
      'line 2: student_name holds "\uFFFD" — the file is not UTF-8; in Excel use Save as → CSV UTF-8',
    )
  })

  it('reads a file saved with semicolons by a French Excel', () => {
    const [record] = parseCsv(`${HEADER.replaceAll(',', ';')}\nIDRAC Toulouse;B1 · Groupe 2;B1;Léa Fontaine;l.fontaine@idrac.example;ST;Stats;fr;12`)
    expect(record).toMatchObject({ institution: 'IDRAC Toulouse', class: 'B1 · Groupe 2', student_email: 'l.fontaine@idrac.example' })
  })
})
