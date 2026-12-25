// Read-only class overview shared by the Node store and the Cloudflare D1 adapter.
// Both already expose the same `eligible`, `scope` and `summary` CTEs, so one text keeps
// their answers identical. Nothing here reads more personal data than the existing roster.

/** A learner with an open round and no activity for this long needs a nudge. */
export const idleAfterMs = 3 * 24 * 60 * 60 * 1000;
export const rosterStatuses = Object.freeze(['active', 'idle', 'finished', 'unsynced']);

export const rosterSteps = Object.freeze(['pre', 'before', 'lessons', 'cases', 'report', 'post', 'after', 'survey', 'results']);
const order = Object.freeze({
  email: 'LOWER(email)',
  step: `CASE step ${rosterSteps.map((step, i) => `WHEN '${step}' THEN ${i}`).join(' ')} END`,
  post: 'post',
  mistakes: 'mistakeCount',
  activity: 'updatedAt',
});
export const rosterSorts = Object.freeze(Object.keys(order));

/** Fixed fragments only: the caller's words never reach the SQL text. */
export function rosterOrder(sort, dir) {
  return ` ORDER BY ${Object.hasOwn(order, sort ?? '') ? `${order[sort]} ${dir === 'desc' ? 'DESC' : 'ASC'} NULLS LAST, id` : 'id'}`;
}

const sentScore = (step, key) => `
  CASE WHEN EXISTS (SELECT 1 FROM json_each(payload,'$.sent') WHERE value='${step}') THEN json_extract(payload,'$.${key}') END`;
const caseScore = id => `
  (SELECT json_extract(value,'$.score') FROM json_each(payload,'$.cases') WHERE json_extract(value,'$.caseId')='${id}' LIMIT 1)`;

/** Follows the `summary` CTE. Each learner is described by the round they saved last. Bind the idle cutoff. */
export const listedSql = `
  , latest AS (
    SELECT o.player_id,r.payload,ROW_NUMBER() OVER (PARTITION BY o.player_id ORDER BY r.updated_at DESC,o.receipt DESC) AS n
    FROM eligible o JOIN rounds r ON r.player_id=o.player_id AND r.round_id=o.round_id
  ), current AS (
    SELECT player_id,json_extract(payload,'$.step') AS step,${sentScore('pre', 'preScore')} AS pre,${sentScore('post', 'postScore')} AS post,
      ${caseScore('case-01')} AS case1,${caseScore('case-02')} AS case2
    FROM latest WHERE n=1
  ), listed AS (
    SELECT s.*,c.step,c.pre,c.post,c.case1,c.case2,
      CASE WHEN c.step IS NULL THEN 'unsynced' WHEN c.step='results' THEN 'finished'
        WHEN s.updatedAt>=? THEN 'active' ELSE 'idle' END AS status
    FROM summary s LEFT JOIN current c ON c.player_id=s.id
  )`;
/** Bind status twice, then step twice. */
const listedWhere = ' WHERE (? IS NULL OR status=?) AND (? IS NULL OR step=?)';
export const listedPage = (sort, dir) => ` SELECT * FROM listed${listedWhere}${rosterOrder(sort, dir)} LIMIT ? OFFSET ?`;
export const listedTotal = ` SELECT COUNT(*) AS total FROM listed${listedWhere}`;
/** People, not rounds: where everyone stands right now. */
export const progressSql = ' SELECT step,status,COUNT(*) AS players FROM listed GROUP BY step,status ORDER BY step,status';

/** Submitted answers per choice. The answer key stays with the question bank. Follows the roster CTE. */
export const choicesSql = `
  SELECT version,test,question,choice,COUNT(*) AS count FROM (
    SELECT json_extract(r.payload,'$.version') AS version,t.value AS test,CAST(a.key AS INTEGER) AS question,a.value AS choice
    FROM eligible o JOIN rounds r ON r.player_id=o.player_id AND r.round_id=o.round_id,
      json_each(r.payload,'$.sent') t,
      json_each(r.payload,CASE t.value WHEN 'pre' THEN '$.preAnswers' ELSE '$.postAnswers' END) a
    WHERE t.value IN ('pre','post')
  ) GROUP BY version,test,question,choice ORDER BY version,test,question,choice`;
