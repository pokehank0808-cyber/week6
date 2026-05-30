import { NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';

// Force this route to be dynamically evaluated to ensure fresh scores are always retrieved
export const dynamic = 'force-dynamic';

interface ScoreEntry {
  name: string;
  score: number;
  date: string;
}

// In-memory fallback if file system writes fail or are restricted
let inMemoryScores: ScoreEntry[] = [
  { name: 'CHAMP', score: 12000, date: new Date().toISOString() },
  { name: 'ARCADE', score: 8500, date: new Date().toISOString() },
  { name: 'BUG_HUNTER', score: 4500, date: new Date().toISOString() },
];

const DATA_DIR = path.join(process.cwd(), 'data');
const SCORES_FILE = path.join(DATA_DIR, 'scores.json');

// Helper to ensure scores file exists and load its contents
async function getScores(): Promise<ScoreEntry[]> {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    try {
      const fileData = await fs.readFile(SCORES_FILE, 'utf-8');
      const parsed = JSON.parse(fileData);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    } catch (e: any) {
      // If file does not exist, initialize it
      if (e.code === 'ENOENT') {
        await fs.writeFile(SCORES_FILE, JSON.stringify(inMemoryScores, null, 2), 'utf-8');
        return inMemoryScores;
      }
    }
  } catch (err) {
    console.error('File system operation failed, using in-memory store:', err);
  }
  return inMemoryScores;
}

// Helper to save a new score
async function saveScore(name: string, score: number): Promise<ScoreEntry[]> {
  const newEntry: ScoreEntry = {
    name: name.trim() || 'Player',
    score: Number(score) || 0,
    date: new Date().toISOString(),
  };

  try {
    const currentScores = await getScores();
    currentScores.push(newEntry);
    
    // Sort descending by score
    currentScores.sort((a, b) => b.score - a.score);

    // Save back to file
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(SCORES_FILE, JSON.stringify(currentScores, null, 2), 'utf-8');
    
    // Keep in-memory store synchronized as well
    inMemoryScores = currentScores;
    return currentScores;
  } catch (err) {
    console.error('Failed to save score to disk, falling back to memory:', err);
    inMemoryScores.push(newEntry);
    inMemoryScores.sort((a, b) => b.score - a.score);
    return inMemoryScores;
  }
}

export async function GET() {
  try {
    const scores = await getScores();
    // Sort scores descending by score value
    const sortedScores = [...scores].sort((a, b) => b.score - a.score);
    return NextResponse.json(sortedScores);
  } catch (err: any) {
    return NextResponse.json({ error: 'Failed to retrieve scores: ' + err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { name, score } = body;

    if (name === undefined || score === undefined) {
      return NextResponse.json({ error: 'Missing required parameters: name and score' }, { status: 400 });
    }

    const updatedScores = await saveScore(String(name), Number(score));
    return NextResponse.json({ success: true, scores: updatedScores });
  } catch (err: any) {
    return NextResponse.json({ error: 'Failed to submit score: ' + err.message }, { status: 500 });
  }
}
