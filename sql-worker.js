importScripts('./vendor/sql-wasm-browser.js');

const sqlite = initSqlJs({ locateFile: name => './vendor/' + name });
const schema = `
CREATE TABLE s(sno TEXT PRIMARY KEY,sn TEXT,sex TEXT,age INT,maj TEXT,dept TEXT);
CREATE TABLE t(tno TEXT PRIMARY KEY,tn TEXT,sex TEXT,age INT,prof TEXT,sal REAL,maj TEXT,dept TEXT);
CREATE TABLE c(cno TEXT PRIMARY KEY,cn TEXT,ct INT);
CREATE TABLE tc(tno TEXT,cno TEXT,PRIMARY KEY(tno,cno));
CREATE TABLE sc(sno TEXT,cno TEXT,score INT,PRIMARY KEY(sno,cno));
`;
const datasets = [
  `INSERT INTO s VALUES ('s1','王彤','女',18,'计算机','信息学院'),('s2','苏乐','女',20,'信息','信息学院'),('s3','顾青','男',21,'计算机','信息学院'),('s4','陈雪','女',19,'数学','理学院'),('s5','徐知','男',20,'自动化','工学院'),('s6','陈雪','女',19,'数学','理学院');
  INSERT INTO t VALUES ('t1','刘杨','男',40,'教授',3610,'计算机','信息学院'),('t2','石丽','女',26,'讲师',2923,'信息','信息学院'),('t3','赵礼','女',50,'教授',4267,'自动化','工学院'),('t4','赵希希','女',36,'副教授',3332,'数学','理学院'),('t5','周赵','男',30,'讲师',3012,'自动化','工学院');
  INSERT INTO c VALUES ('c1','程序设计基础',32),('c2','数据库系统',48),('c3','高等数学',64);
  INSERT INTO tc VALUES ('t1','c1'),('t2','c2'),('t3','c2'),('t3','c3'),('t4','c3'),('t5','c1');
  INSERT INTO sc VALUES ('s1','c1',91),('s1','c2',80),('s1','c3',82),('s2','c1',88),('s2','c2',96),('s3','c3',79),('s3','c2',85),('s5','c2',NULL);`,
  `INSERT INTO s VALUES ('s7','史科','男',19,'工程','工学院'),('s8','方倩','女',18,'信息','信息学院'),('s9','苏莉','女',19,'音乐','艺术学院'),('s10','李和','男',20,'音乐','艺术学院'),('s11','金洁','女',21,'数学',NULL);
  INSERT INTO t VALUES ('t7','刘杨','男',40,'教授',3600,'计算机','工学院'),('t8','赵欣','女',35,'讲师',3200,'音乐','艺术学院'),('t9','蔡敏','女',36,'讲师',3000,'音乐','艺术学院');
  INSERT INTO c VALUES ('c1','离散数学',32),('c2','程序设计基础',32),('c4','模拟电路',36);
  INSERT INTO tc VALUES ('t7','c2'),('t7','c4'),('t8','c1'),('t8','c2'),('t9','c4');
  INSERT INTO sc VALUES ('s7','c1',81),('s7','c2',67),('s7','c4',85),('s8','c1',75),('s9','c2',82),('s9','c4',95),('s11','c4',98);`
];

function query(db, text) {
  if (!/^\s*(?:SELECT|WITH)\b/i.test(text)) throw new Error('请输入一条 SELECT 查询。');
  const iterator = db.iterateStatements(text);
  try {
    const statement = iterator.next().value;
    if (!statement?.getColumnNames().length) throw new Error('查询需要返回数据列。');
    const columns = statement.getColumnNames().length;
    const rows = [];
    while (statement.step()) {
      rows.push(statement.get());
      if (rows.length > 1000) throw new Error('返回结果过多。');
    }
    if (!iterator.next().done) throw new Error('每题只接受一条查询。');
    return { columns, rows };
  } finally {
    iterator.return();
  }
}

function compare(actual, expected, ordered) {
  if (actual.columns !== expected.columns || actual.rows.length !== expected.rows.length) return false;
  const serialized = rows => rows.map(row => JSON.stringify(row)).sort().join('\n');
  if (serialized(actual.rows) !== serialized(expected.rows)) return false;
  return !ordered || actual.rows.every((row, i) => row[1] === expected.rows[i][1]);
}

self.onmessage = async ({ data }) => {
  try {
    const SQL = await sqlite;
    const passed = datasets.every(dataset => {
      const db = new SQL.Database();
      try {
        db.run(schema + dataset + 'PRAGMA query_only = ON;');
        return compare(query(db, data.attempt), query(db, data.expected), data.order);
      } finally {
        db.close();
      }
    });
    postMessage({ passed, message: passed ? '两组练习数据的查询结果均正确。' : '查询能执行，但返回的列、行或排序与题意不一致。' });
  } catch (error) {
    postMessage({ passed: false, message: '查询未通过：' + error.message });
  }
};
