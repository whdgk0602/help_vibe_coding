CREATE VIEW form_stats WITH (security_invoker = true) AS
SELECT f.id AS form_id,
       count(s.id) AS total,
       max(s.received_at) AS last_received_at
FROM forms f
LEFT JOIN submissions s ON s.form_id = f.id
GROUP BY f.id;
