const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const html = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
const source = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].at(-1)[1];
new vm.Script(source); // Check syntax of the complete application script.
function app(setup) {
  const elements = {};
  const context = vm.createContext({
    document: { getElementById(id) { return elements[id] ||= {}; } }
  });
  const helpers = source.slice(source.indexOf('function famOf('), source.indexOf('function renderAnalisisBendahari('));
  const render = source.slice(source.indexOf('function renderStudentList('), source.indexOf('// ===== FAMILY MODAL'));
  vm.runInContext(`
    const FAM_TARGET = 70;
    const TREASURER_ANALYSIS_LEVELS = [
      {prefix: 'TAHUN 4', label: 'Tahun 4'},
      {prefix: 'TAHUN 5', label: 'Tahun 5'}
    ];
    let familiesCache = {}, receiptsCache = {}, students = {}, studentFamily = {};
    const selectedKelas = 'TAHUN 5 CEMERLANG', authedClass = null;
    function canEdit() { return false; }
    ${helpers}
    ${render}
    ${setup}
  `, context);
  return { run: code => vm.runInContext(code, context), elements };
}

test('5C: 27 pupils, 26 families, 24 paid; 16 receipts in 5C do not mean 10 unpaid', () => {
  const a = app(`
    for (let i = 0; i < 26; i++) {
      const fid = 'f' + i, key = 's' + i;
      familiesCache[fid] = {terkumpul: i < 24 ? 70 : 0,
        anak: {[key]: {kelas: selectedKelas}}};
      students[key] = {nama: key}; studentFamily[key] = fid;
      if (i < 24) receiptsCache['r' + i] = {familyId: fid, jumlah: 70,
        statusPengesahan: 'disahkan', kelasRekod: i < 16 ? selectedKelas : 'TAHUN 4 BESTARI'};
    }
    students.twin = {nama: 'Twin'}; studentFamily.twin = 'f0';
    familiesCache.f0.anak.twin = {kelas: selectedKelas};
    renderStudentList();
  `);
  assert.equal(a.elements['st-total'].textContent, 27);
  assert.equal(a.elements['st-bayar'].textContent, 24);
  assert.equal(a.elements['st-belum'].textContent, 2);
  assert.equal(a.run("dataAnalisisAras({prefix:'TAHUN 5'}).kelas[0].lunas"), 24);
  assert.equal(a.run("dataAnalisisAras({prefix:'TAHUN 5'}).keluarga"), 26);
  assert.equal(a.run("dataAnalisisAras({prefix:'TAHUN 5'}).terkumpul"), 1120);
  assert.equal(a.run("dataAnalisisAras({prefix:'TAHUN 5'}).kelas[0].peratus"), 92);
  assert.equal(a.run("dataAnalisisAras({prefix:'TAHUN 5'}).peratus"), 92);
});

test('family paid across classes and years, pending confirmation, partial and exemptions', () => {
  const a = app(`
    familiesCache = {
      paid: {terkumpul: 70, anak: {a:{kelas:selectedKelas}, b:{kelas:'TAHUN 4 BESTARI'}}},
      partial: {terkumpul:35, anak:{c:{kelas:selectedKelas}}},
      exempt: {terkumpul:0, pengecualian:{status:'diluluskan'}, anak:{d:{kelas:selectedKelas}}},
      pendingExempt: {terkumpul:0, pengecualian:{status:'menunggu'}, anak:{e:{kelas:selectedKelas}}}
    };
    receiptsCache = {
      r1: {familyId:'paid',jumlah:35,kelasRekod:selectedKelas,statusPengesahan:'disahkan'},
      r2: {familyId:'paid',jumlah:35,kelasRekod:'TAHUN 4 BESTARI',statusPengesahan:'menunggu'},
      r3: {familyId:'partial',jumlah:35,kelasRekod:selectedKelas,statusPengesahan:'disahkan'}
    };
  `);
  for (const prefix of ['TAHUN 4', 'TAHUN 5', '']) {
    assert.equal(a.run(`dataAnalisisAras({prefix:'${prefix}'}).lunas`), 1);
  }
  assert.equal(a.run("dataAnalisisAras({prefix:'TAHUN 5'}).keluarga"), 3);
  assert.equal(a.run("dataAnalisisAras({prefix:'TAHUN 5'}).dikecualikan"), 1);
  assert.equal(a.run("dataAnalisisAras({prefix:'TAHUN 5'}).sasaran"), 210);
  assert.equal(a.run("dataAnalisisAras({prefix:'',isOverall:true}).terkumpul"), 70);
  a.run("familiesCache.paid.terkumpul = 35; delete receiptsCache.r2;");
  assert.equal(a.run("dataAnalisisAras({prefix:'TAHUN 5'}).lunas"), 0);
});

test('guardian IC is normalized; families without IC stay distinct', () => {
  const a = app(`
    familiesCache = {
      a:{ic:'123-456',terkumpul:70,anak:{a:{kelas:selectedKelas}}},
      b:{ic:'123456',terkumpul:70,anak:{b:{kelas:selectedKelas}}},
      c:{terkumpul:0,anak:{c:{kelas:selectedKelas}}},
      d:{terkumpul:0,anak:{d:{kelas:selectedKelas}}}
    };
  `);
  assert.equal(a.run("dataAnalisisAras({prefix:'TAHUN 5'}).keluarga"), 3);
  assert.equal(a.run("dataAnalisisAras({prefix:'TAHUN 5'}).lunas"), 1);
});

test('dashboard ranks by percentage of families paid, even if another class receives more money', () => {
  const a = app(`
    const other = 'TAHUN 5 BESTARI';
    familiesCache = {
      paid: {terkumpul:70, anak:{a:{kelas:selectedKelas}, b:{kelas:other}}},
      unpaid: {terkumpul:0, anak:{c:{kelas:other}}}
    };
    receiptsCache = {
      r1:{familyId:'paid', jumlah:70, kelasRekod:other, statusPengesahan:'disahkan'}
    };
  `);
  assert.equal(a.run("dataAnalisisAras({prefix:'TAHUN 5'}).kelas.map(k => k.peratus).join(',')"), '100,50');
  assert.equal(a.run("dataAnalisisAras({prefix:'TAHUN 5'}).kelas.map(k => k.terkumpul).join(',')"), '0,70');
});
