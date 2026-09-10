import json, asyncio, asyncpg, os
from dotenv import load_dotenv
load_dotenv()

async def seed():
    with open('sample_trajectories.json') as f:
        data = json.load(f)
    conn = await asyncpg.connect(os.environ['DATABASE_URL'])
    for row in data:
        await conn.execute(
            '''
            INSERT INTO career_trajectories
                (trajectory_id, version, title, subtitle, industry, transition_type,
                 career_stage, difficulty, total_duration_months_min,
                 total_duration_months_max, document)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
            ON CONFLICT (trajectory_id) DO UPDATE SET document = EXCLUDED.document
            ''',
            row.get('trajectory_id'), row.get('version'), row.get('title'),
            row.get('subtitle'), row.get('industry'), row.get('transition_type'),
            row.get('career_stage'), row.get('difficulty'),
            row.get('total_duration_months_min'), row.get('total_duration_months_max'),
            json.dumps(row)
        )
        fp = row.get('future_proofing', {})
        ai = fp.get('ai_impact_on_trajectory', {})
        print(f"{row['trajectory_id']}: ai_impact level = {ai.get('impact_level', 'MISSING')}")
    await conn.close()
    print('Done seeding', len(data), 'trajectories')

asyncio.run(seed())
