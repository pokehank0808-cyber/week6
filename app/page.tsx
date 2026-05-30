'use client';

import React, { useEffect, useRef, useState } from 'react';

// Game constants
const CANVAS_WIDTH = 600;
const CANVAS_HEIGHT = 500;
const PLAYER_SPEED = 5;
const LASER_SPEED = 7;
const ENEMY_LASER_SPEED = 3.5;
const INVINCIBILITY_DURATION = 1500; // ms

interface Star {
  x: number;
  y: number;
  size: number;
  speed: number;
}

interface Alien {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  type: 'red' | 'yellow' | 'cyan';
  points: number;
  alive: boolean;
  xDir: number;
  originalX: number; // for formation offset
  originalY: number; // for formation offset
  isDiving: boolean;
  diveAngle: number;
  diveSpeed: number;
  diveX: number;
  diveY: number;
}

interface Laser {
  x: number;
  y: number;
  width: number;
  height: number;
  speed: number;
  fromPlayer: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  alpha: number;
  decay: number;
  size: number;
}

interface LeaderboardEntry {
  name: string;
  score: number;
  date: string;
}

// Retro Synthesizer Sound Effects using Web Audio API
const playRetroSound = (type: 'shoot' | 'explosion' | 'playerHit' | 'gameOver') => {
  if (typeof window === 'undefined') return;
  try {
    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    
    if (type === 'shoot') {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(550, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(100, audioCtx.currentTime + 0.12);
      
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.12);
      
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.12);
    } 
    else if (type === 'explosion') {
      // Create white noise for explosion
      const bufferSize = audioCtx.sampleRate * 0.2;
      const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      
      const noiseNode = audioCtx.createBufferSource();
      noiseNode.buffer = buffer;
      
      const filterNode = audioCtx.createBiquadFilter();
      filterNode.type = 'lowpass';
      filterNode.frequency.setValueAtTime(600, audioCtx.currentTime);
      filterNode.frequency.exponentialRampToValueAtTime(50, audioCtx.currentTime + 0.2);
      
      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.2);
      
      noiseNode.connect(filterNode);
      filterNode.connect(gain);
      gain.connect(audioCtx.destination);
      
      noiseNode.start();
      noiseNode.stop(audioCtx.currentTime + 0.2);
    } 
    else if (type === 'playerHit') {
      const osc = audioCtx.createOscillator();
      const osc2 = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(180, audioCtx.currentTime);
      osc.frequency.linearRampToValueAtTime(40, audioCtx.currentTime + 0.4);
      
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(175, audioCtx.currentTime);
      osc2.frequency.linearRampToValueAtTime(35, audioCtx.currentTime + 0.4);
      
      gain.gain.setValueAtTime(0.18, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.4);
      
      osc.connect(gain);
      osc2.connect(gain);
      gain.connect(audioCtx.destination);
      
      osc.start();
      osc2.start();
      osc.stop(audioCtx.currentTime + 0.4);
      osc2.stop(audioCtx.currentTime + 0.4);
    }
    else if (type === 'gameOver') {
      // Arpeggio of sad tones
      const notes = [220, 196, 165, 130]; // A3, G3, E3, C3
      notes.forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime + idx * 0.15);
        
        gain.gain.setValueAtTime(0, audioCtx.currentTime + idx * 0.15);
        gain.gain.linearRampToValueAtTime(0.1, audioCtx.currentTime + idx * 0.15 + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + idx * 0.15 + 0.3);
        
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        
        osc.start(audioCtx.currentTime + idx * 0.15);
        osc.stop(audioCtx.currentTime + idx * 0.15 + 0.35);
      });
    }
  } catch (err) {
    console.error('AudioContext synthesis blocked or unsupported in this environment:', err);
  }
};

export default function GamePage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // React state variables
  const [gameState, setGameState] = useState<'START' | 'PLAYING' | 'GAMEOVER'>('START');
  const [score, setScore] = useState<number>(0);
  const [lives, setLives] = useState<number>(3);
  const [level, setLevel] = useState<number>(1);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  
  // High scores submission form states
  const [playerName, setPlayerName] = useState<string>('');
  const [playerScoreInput, setPlayerScoreInput] = useState<string>('0');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitMessage, setSubmitMessage] = useState<string>('');

  // Game Engine Mutable States (via refs to maintain smooth, consistent 60FPS animation frames without React rendering overhead)
  const gameEngineRef = useRef({
    playerX: CANVAS_WIDTH / 2 - 20,
    playerY: CANVAS_HEIGHT - 50,
    playerWidth: 40,
    playerHeight: 30,
    lastShotTime: 0,
    invincibilityEnd: 0,
    isFlashing: false,
    
    // Arrays
    stars: [] as Star[],
    aliens: [] as Alien[],
    lasers: [] as Laser[],
    particles: [] as Particle[],
    
    // Keyboard controller
    keysPressed: {} as Record<string, boolean>,
    
    // Wave state
    formationDirection: 1, // 1 for Right, -1 for Left
    formationOffset: 0,
    formationShiftDown: false,
    enemyShootCooldown: 0,
  });

  // Fetch leaderboard data
  const fetchLeaderboard = async () => {
    try {
      const res = await fetch('/api/scores');
      if (res.ok) {
        const data = await res.json();
        setLeaderboard(data);
      }
    } catch (err) {
      console.error('Failed to load high scores:', err);
    }
  };

  // Pre-load scores on mount
  useEffect(() => {
    fetchLeaderboard();
  }, []);

  // Keyboard Event Bindings
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Prevent browser scroll behaviors on game keys
      if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW'].includes(e.code)) {
        e.preventDefault();
      }
      gameEngineRef.current.keysPressed[e.code] = true;
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      gameEngineRef.current.keysPressed[e.code] = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // Initialize background starfield
  useEffect(() => {
    const stars: Star[] = [];
    for (let i = 0; i < 60; i++) {
      stars.push({
        x: Math.random() * CANVAS_WIDTH,
        y: Math.random() * CANVAS_HEIGHT,
        size: Math.random() * 2 + 0.5,
        speed: Math.random() * 1.5 + 0.5,
      });
    }
    gameEngineRef.current.stars = stars;
  }, []);

  // Score Submit Action
  const handleSubmitScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playerName.trim()) {
      setSubmitMessage('⚠️ Please enter player name!');
      return;
    }

    setIsSubmitting(true);
    setSubmitMessage('');

    try {
      const res = await fetch('/api/scores', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: playerName.trim(),
          score: Number(playerScoreInput) || 0,
        }),
      });

      if (res.ok) {
        setSubmitMessage('🚀 Score submitted successfully!');
        setPlayerName('');
        // Reload Leaderboard
        await fetchLeaderboard();
      } else {
        const errorData = await res.json();
        setSubmitMessage(`❌ Error: ${errorData.error || 'Submission failed'}`);
      }
    } catch (err) {
      setSubmitMessage('❌ Network error! Could not connect to API.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Reset/Start the game
  const startGame = () => {
    const engine = gameEngineRef.current;
    engine.playerX = CANVAS_WIDTH / 2 - 20;
    engine.playerY = CANVAS_HEIGHT - 50;
    engine.lasers = [];
    engine.particles = [];
    engine.keysPressed = {};
    engine.formationDirection = 1;
    engine.formationOffset = 0;
    engine.invincibilityEnd = 0;
    
    setScore(0);
    setLives(3);
    setLevel(1);
    
    // Spawn Wave 1
    spawnWave(1);
    
    setGameState('PLAYING');
    playRetroSound('shoot');
  };

  // Spawns a grid of aliens
  const spawnWave = (currentLevel: number) => {
    const engine = gameEngineRef.current;
    const columns = 5;
    const rows = 3;
    const aliens: Alien[] = [];
    
    const startX = 120;
    const startY = 60;
    const spacingX = 75;
    const spacingY = 40;

    let id = 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < columns; c++) {
        let type: 'red' | 'yellow' | 'cyan' = 'cyan';
        let points = 10;
        
        if (r === 0) {
          type = 'red';
          points = 30;
        } else if (r === 1) {
          type = 'yellow';
          points = 20;
        }

        aliens.push({
          id: id++,
          x: startX + c * spacingX,
          y: startY + r * spacingY,
          width: 32,
          height: 24,
          type,
          points,
          alive: true,
          xDir: 1,
          originalX: startX + c * spacingX,
          originalY: startY + r * spacingY,
          isDiving: false,
          diveAngle: 0,
          diveSpeed: 2.5 + currentLevel * 0.3,
          diveX: 0,
          diveY: 0,
        });
      }
    }
    engine.aliens = aliens;
  };

  // Game Render and Physics Frame Loop
  useEffect(() => {
    if (gameState !== 'PLAYING') return;

    let animId: number;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const gameLoop = () => {
      updateGamePhysics();
      renderGameScreen(ctx);
      animId = requestAnimationFrame(gameLoop);
    };

    // Run loop
    animId = requestAnimationFrame(gameLoop);

    return () => {
      cancelAnimationFrame(animId);
    };
  }, [gameState]);

  // Main Physics Engine Update
  const updateGamePhysics = () => {
    const engine = gameEngineRef.current;
    const now = Date.now();

    // 1. Move Background Stars
    engine.stars.forEach(star => {
      star.y += star.speed;
      if (star.y > CANVAS_HEIGHT) {
        star.y = 0;
        star.x = Math.random() * CANVAS_WIDTH;
      }
    });

    // 2. Move Player (check boundaries)
    if (engine.keysPressed['ArrowLeft'] || engine.keysPressed['KeyA']) {
      engine.playerX = Math.max(10, engine.playerX - PLAYER_SPEED);
    }
    if (engine.keysPressed['ArrowRight'] || engine.keysPressed['KeyD']) {
      engine.playerX = Math.min(CANVAS_WIDTH - engine.playerWidth - 10, engine.playerX + PLAYER_SPEED);
    }

    // 3. Player Shoot
    if (engine.keysPressed['Space'] || engine.keysPressed['KeyW'] || engine.keysPressed['ArrowUp']) {
      if (now - engine.lastShotTime > 250) { // Limit rate of fire to 250ms
        engine.lasers.push({
          x: engine.playerX + engine.playerWidth / 2 - 1.5,
          y: engine.playerY - 12,
          width: 3,
          height: 12,
          speed: -LASER_SPEED,
          fromPlayer: true,
        });
        engine.lastShotTime = now;
        playRetroSound('shoot');
      }
    }

    // 4. Update and Filter Lasers (Out of bounds bounds)
    engine.lasers.forEach(laser => {
      laser.y += laser.speed;
    });
    engine.lasers = engine.lasers.filter(laser => laser.y > -20 && laser.y < CANVAS_HEIGHT + 20);

    // 5. Update Explosion Particles
    engine.particles.forEach(p => {
      p.x += p.vx;
      p.y += p.vy;
      p.alpha -= p.decay;
    });
    engine.particles = engine.particles.filter(p => p.alpha > 0);

    // 6. Spawn Alien Dive-Bomb Attacks (Random Chance)
    const activeAliens = engine.aliens.filter(a => a.alive && !a.isDiving);
    if (activeAliens.length > 0 && Math.random() < 0.004 + level * 0.002) {
      const diver = activeAliens[Math.floor(Math.random() * activeAliens.length)];
      diver.isDiving = true;
      diver.diveX = diver.x;
      diver.diveY = diver.y;
      diver.diveAngle = Math.atan2(engine.playerY - diver.y, engine.playerX - diver.x);
    }

    // 7. Spawning Alien Shooting (Random Chance)
    engine.enemyShootCooldown++;
    if (engine.enemyShootCooldown > Math.max(35 - level * 4, 15)) {
      const shootingAliens = engine.aliens.filter(a => a.alive);
      if (shootingAliens.length > 0 && Math.random() < 0.35) {
        const shooter = shootingAliens[Math.floor(Math.random() * shootingAliens.length)];
        engine.lasers.push({
          x: shooter.x + shooter.width / 2,
          y: shooter.y + shooter.height,
          width: 3,
          height: 10,
          speed: ENEMY_LASER_SPEED + level * 0.2,
          fromPlayer: false,
        });
        engine.enemyShootCooldown = 0;
      }
    }

    // 8. Update Aliens Positioning
    let changeDir = false;
    // Slide range bounds
    const sideLimit = 60;
    engine.formationOffset += engine.formationDirection * (1.0 + level * 0.15);
    
    if (Math.abs(engine.formationOffset) > sideLimit) {
      engine.formationDirection *= -1;
      changeDir = true;
    }

    engine.aliens.forEach(alien => {
      if (!alien.alive) return;

      if (alien.isDiving) {
        // Move dive-bombing alien down towards player coordinates
        alien.diveY += alien.diveSpeed;
        alien.diveX += Math.cos(alien.diveAngle) * (alien.diveSpeed * 0.6);
        alien.x = alien.diveX;
        alien.y = alien.diveY;

        // Wrap back to formation if flies below boundary
        if (alien.y > CANVAS_HEIGHT + 30) {
          alien.isDiving = false;
          alien.x = alien.originalX + engine.formationOffset;
          alien.y = alien.originalY;
        }
      } else {
        // Standard Grid Slide
        alien.x = alien.originalX + engine.formationOffset;
        if (changeDir) {
          alien.originalY += 8; // Drop down!
        }
        alien.y = alien.originalY;
      }
    });

    // Check if aliens reached player's baseline altitude (Triggers automatic Game Over)
    const standardGridBottomReached = engine.aliens.some(a => a.alive && a.y + a.height > engine.playerY);
    if (standardGridBottomReached) {
      setLives(0);
      triggerGameOver();
      return;
    }

    // 9. Collision Detections
    // Case A: Player lasers hitting Aliens
    engine.lasers.forEach(laser => {
      if (!laser.fromPlayer) return;

      engine.aliens.forEach(alien => {
        if (!alien.alive) return;

        // Collision logic bounding boxes
        if (
          laser.x < alien.x + alien.width &&
          laser.x + laser.width > alien.x &&
          laser.y < alien.y + alien.height &&
          laser.y + laser.height > alien.y
        ) {
          // Hit detected!
          alien.alive = false;
          alien.isDiving = false;
          laser.y = -999; // destroy laser

          // Increase Score state
          setScore(prev => {
            const nextScore = prev + alien.points;
            // Sync form field value
            setPlayerScoreInput(String(nextScore));
            return nextScore;
          });

          // Retro explode audio
          playRetroSound('explosion');

          // Generate spark particles
          let colors = ['#00f2fe', '#39ff14', '#ffff33'];
          if (alien.type === 'red') colors = ['#ff007f', '#ff7b00', '#ffff00'];
          else if (alien.type === 'yellow') colors = ['#ffea00', '#ffaa00', '#fff'];

          for (let i = 0; i < 12; i++) {
            const angle = Math.random() * Math.PI * 2;
            const velocity = Math.random() * 3 + 1;
            engine.particles.push({
              x: alien.x + alien.width / 2,
              y: alien.y + alien.height / 2,
              vx: Math.cos(angle) * velocity,
              vy: Math.sin(angle) * velocity,
              color: colors[Math.floor(Math.random() * colors.length)],
              alpha: 1,
              decay: Math.random() * 0.05 + 0.02,
              size: Math.random() * 3 + 1,
            });
          }
        }
      });
    });

    // Check if Wave Completed (all dead)
    const aliveCount = engine.aliens.filter(a => a.alive).length;
    if (aliveCount === 0) {
      setLevel(prev => {
        const nextLevel = prev + 1;
        spawnWave(nextLevel);
        return nextLevel;
      });
    }

    // Case B: Enemy Lasers or Diving Aliens hitting Player
    const isInvincible = now < engine.invincibilityEnd;
    if (!isInvincible) {
      // Check laser hits
      engine.lasers.forEach(laser => {
        if (laser.fromPlayer) return;

        if (
          laser.x < engine.playerX + engine.playerWidth &&
          laser.x + laser.width > engine.playerX &&
          laser.y < engine.playerY + engine.playerHeight &&
          laser.y + laser.height > engine.playerY
        ) {
          // Hits player
          laser.y = 9999; // destroy laser
          handlePlayerHit();
        }
      });

      // Check diving aliens crashing into player
      engine.aliens.forEach(alien => {
        if (!alien.alive) return;

        if (
          alien.x < engine.playerX + engine.playerWidth &&
          alien.x + alien.width > engine.playerX &&
          alien.y < engine.playerY + engine.playerHeight &&
          alien.y + alien.height > engine.playerY
        ) {
          alien.alive = false;
          playRetroSound('explosion');
          handlePlayerHit();
        }
      });
    }

    // Toggle flash overlay if player is invincible
    if (isInvincible) {
      engine.isFlashing = Math.floor(now / 100) % 2 === 0;
    } else {
      engine.isFlashing = false;
    }
  };

  const handlePlayerHit = () => {
    const engine = gameEngineRef.current;
    playRetroSound('playerHit');
    
    // Particle flash on hit
    for (let i = 0; i < 20; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * 4 + 2;
      engine.particles.push({
        x: engine.playerX + engine.playerWidth / 2,
        y: engine.playerY + engine.playerHeight / 2,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color: '#ff007f',
        alpha: 1,
        decay: 0.03,
        size: Math.random() * 4 + 1.5,
      });
    }

    setLives(prev => {
      const nextLives = prev - 1;
      if (nextLives <= 0) {
        triggerGameOver();
      } else {
        // Trigger invincibility shielding
        engine.invincibilityEnd = Date.now() + INVINCIBILITY_DURATION;
      }
      return nextLives;
    });
  };

  const triggerGameOver = () => {
    setGameState('GAMEOVER');
    playRetroSound('gameOver');
  };

  // Full Canvas Rendering Context
  const renderGameScreen = (ctx: CanvasRenderingContext2D) => {
    const engine = gameEngineRef.current;

    // A. Clear and paint solid background
    ctx.fillStyle = '#020006';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // B. Draw Cosmic Starfield
    ctx.fillStyle = '#ffffff';
    engine.stars.forEach(star => {
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(star.speed / 1.5, 1)})`;
      ctx.fillRect(star.x, star.y, star.size, star.size);
    });

    // C. Draw Exploding Particles
    engine.particles.forEach(p => {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // D. Draw Steel Balls (Player) and Glowing Spit (Enemies)
    engine.lasers.forEach(laser => {
      ctx.save();
      if (laser.fromPlayer) {
        // Draw 3D Steel Ball sphere
        const cx = laser.x + laser.width / 2;
        const cy = laser.y + laser.height / 2;
        const r = 5.5; // Radius of steel ball
        
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#00f2fe';
        
        // Steel ball shiny silver gradient
        const grad = ctx.createRadialGradient(cx - 2, cy - 2, 1, cx, cy, r);
        grad.addColorStop(0, '#ffffff'); // shiny highlight
        grad.addColorStop(0.35, '#a5b1c2'); // steel gray
        grad.addColorStop(1, '#2f3542'); // dark steel shadows
        
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Draw glowing alien spider venom spit
        ctx.shadowBlur = 8;
        ctx.shadowColor = '#ff007f';
        ctx.fillStyle = '#ff007f';
        ctx.fillRect(laser.x, laser.y, laser.width, laser.height);
      }
      ctx.restore();
    });

    // E. Draw Spiders (Crawling & Wiggling)
    engine.aliens.forEach(alien => {
      if (!alien.alive) return;

      ctx.save();
      
      // Color coding spiders by points tier
      let bodyColor = '#00f2fe';
      let accentColor = '#00c3ff';
      if (alien.type === 'red') {
        bodyColor = '#ff007f';
        accentColor = '#ff3300';
      } else if (alien.type === 'yellow') {
        bodyColor = '#ffea00';
        accentColor = '#d4c200';
      }

      ctx.shadowBlur = 8;
      ctx.shadowColor = bodyColor;
      ctx.fillStyle = bodyColor;
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.8;

      const cx = alien.x + alien.width / 2;
      const cy = alien.y + alien.height / 2;
      const hw = alien.width / 2;
      const hh = alien.height / 2;

      // Animate spider legs using wiggling sine wave based on time and alien ID
      const legWiggle = Math.sin(Date.now() / 120 + alien.id) * 4;

      // Draw 8 wiggling spider legs branching out from center body
      ctx.beginPath();
      // Left side legs
      ctx.moveTo(cx - 2, cy - 2);
      ctx.quadraticCurveTo(cx - hw - 4, cy - hh - legWiggle, cx - hw - 6, cy - hh + legWiggle);
      ctx.moveTo(cx - 2, cy);
      ctx.quadraticCurveTo(cx - hw - 6, cy - legWiggle, cx - hw - 8, cy + legWiggle);
      ctx.moveTo(cx - 2, cy + 2);
      ctx.quadraticCurveTo(cx - hw - 6, cy + legWiggle, cx - hw - 8, cy + hh - legWiggle);
      ctx.moveTo(cx - 2, cy + 4);
      ctx.quadraticCurveTo(cx - hw - 3, cy + hh + legWiggle, cx - hw - 4, cy + hh + 4 + legWiggle);
      
      // Right side legs
      ctx.moveTo(cx + 2, cy - 2);
      ctx.quadraticCurveTo(cx + hw + 4, cy - hh + legWiggle, cx + hw + 6, cy - hh - legWiggle);
      ctx.moveTo(cx + 2, cy);
      ctx.quadraticCurveTo(cx + hw + 6, cy + legWiggle, cx + hw + 8, cy - legWiggle);
      ctx.moveTo(cx + 2, cy + 2);
      ctx.quadraticCurveTo(cx + hw + 6, cy - legWiggle, cx + hw + 8, cy + hh + legWiggle);
      ctx.moveTo(cx + 2, cy + 4);
      ctx.quadraticCurveTo(cx + hw + 3, cy + hh - legWiggle, cx + hw + 4, cy + hh + 4 - legWiggle);
      ctx.stroke();

      // Draw specialized spider shapes depending on point type
      if (alien.type === 'red') {
        // Red Top Spider (Black Widow theme - bulbous belly and head)
        // Abdomen
        ctx.fillStyle = '#0a0514';
        ctx.strokeStyle = '#ff007f';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 3, 7, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Cephalothorax
        ctx.fillStyle = '#ff007f';
        ctx.beginPath();
        ctx.arc(cx, cy - 5, 4.5, 0, Math.PI * 2);
        ctx.fill();

        // Hourglass indicator on back
        ctx.fillStyle = '#ffea00';
        ctx.beginPath();
        ctx.moveTo(cx - 2, cy + 1);
        ctx.lineTo(cx + 2, cy + 1);
        ctx.lineTo(cx, cy + 4);
        ctx.closePath();
        ctx.fill();

        // Eyes
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(cx - 2.5, cy - 7, 1.2, 1.2);
        ctx.fillRect(cx + 1.5, cy - 7, 1.2, 1.2);
      } 
      else if (alien.type === 'yellow') {
        // Yellow Middle Spider (Spiky Orb Weaver)
        ctx.beginPath();
        ctx.moveTo(cx, cy + 10);
        ctx.lineTo(cx - 7, cy + 5);
        ctx.lineTo(cx - 9, cy - 1);
        ctx.lineTo(cx - 5, cy - 6);
        ctx.lineTo(cx, cy - 3);
        ctx.lineTo(cx + 5, cy - 6);
        ctx.lineTo(cx + 9, cy - 1);
        ctx.lineTo(cx + 7, cy + 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Stripe markings
        ctx.fillStyle = '#0a0514';
        ctx.fillRect(cx - 5, cy + 1, 10, 2);
        ctx.fillRect(cx - 6, cy - 2, 12, 1.8);

        // Fangs
        ctx.strokeStyle = '#ffea00';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(cx - 3, cy - 6);
        ctx.lineTo(cx - 4, cy - 9);
        ctx.moveTo(cx + 3, cy - 6);
        ctx.lineTo(cx + 4, cy - 9);
        ctx.stroke();
      } 
      else {
        // Cyan Bottom Spider (Jumping Spider with big cute glowing eyes)
        ctx.beginPath();
        ctx.arc(cx, cy + 2, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Big center eyes
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx - 3.5, cy - 3, 2.5, 0, Math.PI * 2);
        ctx.arc(cx + 3.5, cy - 3, 2.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#000000';
        ctx.beginPath();
        ctx.arc(cx - 3.5, cy - 3, 1.5, 0, Math.PI * 2);
        ctx.arc(cx + 3.5, cy - 3, 1.5, 0, Math.PI * 2);
        ctx.fill();

        // Extra side eyes
        ctx.fillStyle = '#39ff14';
        ctx.beginPath();
        ctx.arc(cx - 7, cy - 1, 1, 0, Math.PI * 2);
        ctx.arc(cx + 7, cy - 1, 1, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    });

    // F. Draw Player Bird with flapping wings (unless flashing on invincibility)
    if (!engine.isFlashing) {
      ctx.save();
      
      const px = engine.playerX;
      const py = engine.playerY;
      const pw = engine.playerWidth;
      const ph = engine.playerHeight;
      const cx = px + pw / 2;
      const cy = py + ph / 2;

      ctx.shadowBlur = 12;
      ctx.shadowColor = '#00f2fe';
      ctx.fillStyle = '#00f2fe';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;

      // Animate wing flap using simple sine oscillator
      const wingSweep = Math.sin(Date.now() / 110) * 12;

      // Draw Flapping Wings
      ctx.beginPath();
      // Left wing
      ctx.moveTo(cx - 4, cy);
      ctx.bezierCurveTo(cx - pw * 0.6, cy - ph * 0.45 + wingSweep, cx - pw * 0.8, cy - ph * 0.15 + wingSweep, cx - pw * 0.9, cy + wingSweep);
      ctx.bezierCurveTo(cx - pw * 0.6, cy + ph * 0.3, cx - pw * 0.3, cy + ph * 0.2, cx - 4, cy + ph * 0.1);
      
      // Right wing
      ctx.moveTo(cx + 4, cy);
      ctx.bezierCurveTo(cx + pw * 0.6, cy - ph * 0.45 + wingSweep, cx + pw * 0.8, cy - ph * 0.15 + wingSweep, cx + pw * 0.9, cy + wingSweep);
      ctx.bezierCurveTo(cx + pw * 0.6, cy + ph * 0.3, cx + pw * 0.3, cy + ph * 0.2, cx + 4, cy + ph * 0.1);
      ctx.fill();
      ctx.stroke();

      // Draw tail feathers
      ctx.fillStyle = '#ff007f';
      ctx.shadowColor = '#ff007f';
      ctx.beginPath();
      ctx.moveTo(cx - 5, cy + ph * 0.25);
      ctx.lineTo(cx - 9, cy + ph * 0.8);
      ctx.lineTo(cx, cy + ph * 0.55);
      ctx.lineTo(cx + 9, cy + ph * 0.8);
      ctx.lineTo(cx + 5, cy + ph * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Draw chubby bird body
      ctx.fillStyle = '#00f2fe';
      ctx.shadowColor = '#00f2fe';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 1, 9.5, 11.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Draw head
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, cy - 10, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Draw cute yellow beak pointing up
      ctx.fillStyle = '#ffea00';
      ctx.shadowColor = '#ffea00';
      ctx.beginPath();
      ctx.moveTo(cx - 3.5, cy - 12);
      ctx.lineTo(cx, cy - 19.5);
      ctx.lineTo(cx + 3.5, cy - 12);
      ctx.closePath();
      ctx.fill();

      // Draw eyes
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.arc(cx - 2.5, cy - 11, 1.2, 0, Math.PI * 2);
      ctx.arc(cx + 2.5, cy - 11, 1.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  };

  // Manual Trigger to fire on mobile
  const handleMobileFire = () => {
    if (gameState !== 'PLAYING') return;
    const engine = gameEngineRef.current;
    const now = Date.now();
    if (now - engine.lastShotTime > 250) {
      engine.lasers.push({
        x: engine.playerX + engine.playerWidth / 2 - 1.5,
        y: engine.playerY - 12,
        width: 3,
        height: 12,
        speed: -LASER_SPEED,
        fromPlayer: true,
      });
      engine.lastShotTime = now;
      playRetroSound('shoot');
    }
  };

  // Manual touch moves
  const handleMobileMove = (direction: 'left' | 'right' | 'stop') => {
    if (gameState !== 'PLAYING') return;
    const keys = gameEngineRef.current.keysPressed;
    if (direction === 'left') {
      keys['ArrowLeft'] = true;
      keys['ArrowRight'] = false;
    } else if (direction === 'right') {
      keys['ArrowRight'] = true;
      keys['ArrowLeft'] = false;
    } else {
      keys['ArrowLeft'] = false;
      keys['ArrowRight'] = false;
    }
  };

  return (
    <>
      <div className="grid-bg"></div>

      <div className="cabinet-outer">
        {/* Left column: Arcade Cabinet Screen */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', alignItems: 'center' }}>
          
          {/* Header Marquee Banner */}
          <div className="glass-panel" style={{ width: '100%', textAlign: 'center', borderBottom: '3px solid var(--neon-cyan)' }}>
            <h1 className="neon-text-cyan font-arcade" style={{ fontSize: '1.8rem', textShadow: '0 0 10px rgba(0, 242, 254, 0.7)' }}>
              太空小鳥打蜘蛛
            </h1>
            <p className="neon-text-magenta" style={{ fontSize: '0.9rem', marginTop: '0.4rem', fontFamily: 'var(--font-mono)' }}>
              BIRD VS SPIDERswarm • NEXT-GEN RETRO ARCADE
            </p>
          </div>

          {/* Core Game Box */}
          <div className="glass-panel" style={{ position: 'relative', width: '100%', padding: '0.5rem', display: 'flex', justifyContent: 'center', background: '#000', borderRadius: '12px', border: '3px solid var(--neon-purple)' }}>
            
            {/* HTML5 Game Canvas */}
            <canvas
              ref={canvasRef}
              width={CANVAS_WIDTH}
              height={CANVAS_HEIGHT}
              style={{
                width: '100%',
                maxWidth: '600px',
                aspectRatio: '600/500',
                background: '#020006',
                display: gameState === 'PLAYING' ? 'block' : 'none',
                borderRadius: '6px',
              }}
            />

            {/* A. START SCREEN OVERLAY */}
            {gameState === 'START' && (
              <div style={{
                width: '100%',
                aspectRatio: '600/500',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
                textAlign: 'center',
                background: 'radial-gradient(circle at center, #0f082e 0%, #020006 100%)',
                borderRadius: '6px',
                padding: '2rem',
              }}>
                <div style={{ animation: 'blink 1.5s infinite', marginBottom: '2rem' }}>
                  <span className="neon-text-yellow font-arcade" style={{ fontSize: '1.2rem' }}>INSERT COIN</span>
                </div>

                <div style={{ marginBottom: '2rem' }}>
                  <h2 className="neon-text-cyan font-arcade" style={{ fontSize: '1.6rem', marginBottom: '0.8rem' }}>READY PLAYER ONE</h2>
                  <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: '0.95rem', fontFamily: 'var(--font-mono)' }}>
                    🎯 Launch steel balls to smash crawling spiders! Flap to survive!
                  </p>
                </div>

                <button className="btn-arcade" onClick={startGame} style={{ fontSize: '1rem', padding: '1rem 2.5rem' }}>
                  START GAME
                </button>
              </div>
            )}

            {/* B. GAME OVER SCREEN & DATA SUBMISSION PORTAL */}
            {gameState === 'GAMEOVER' && (
              <div style={{
                width: '100%',
                aspectRatio: '600/500',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
                background: 'rgba(5, 2, 12, 0.92)',
                borderRadius: '6px',
                padding: '1.5rem',
                zIndex: 10,
                boxShadow: 'inset 0 0 50px rgba(255, 0, 127, 0.2)',
              }}>
                <h2 className="neon-text-magenta font-arcade" style={{ fontSize: '2rem', marginBottom: '0.8rem', animation: 'blink 1.2s infinite' }}>
                  GAME OVER
                </h2>

                <div style={{ width: '100%', maxWidth: '360px', margin: '0.5rem 0' }}>
                  <div className="glass-panel" style={{ padding: '1rem 1.5rem', border: '1px solid rgba(255, 0, 127, 0.4)', background: 'rgba(15, 5, 20, 0.9)' }}>
                    <div style={{ textAlign: 'center', marginBottom: '0.8rem' }}>
                      <span style={{ color: '#fff', fontSize: '0.95rem', marginRight: '0.5rem' }}>YOUR FINAL SCORE:</span>
                      <strong className="neon-text-yellow font-arcade" style={{ fontSize: '1.3rem' }}>{score}</strong>
                    </div>

                    {/* Data Submission form */}
                    <form onSubmit={handleSubmitScore}>
                      <div className="cyber-input-group">
                        <label className="cyber-label">1. Player Name / 玩家姓名</label>
                        <input
                          type="text"
                          className="cyber-input"
                          placeholder="ENTER NAME..."
                          maxLength={12}
                          value={playerName}
                          onChange={(e) => setPlayerName(e.target.value)}
                        />
                      </div>

                      <div className="cyber-input-group">
                        <label className="cyber-label">2. Game Score / 編輯分數</label>
                        <input
                          type="number"
                          className="cyber-input"
                          value={playerScoreInput}
                          onChange={(e) => setPlayerScoreInput(e.target.value)}
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="btn-arcade btn-arcade-magenta"
                        style={{ width: '100%', padding: '0.75rem', fontSize: '0.85rem' }}
                      >
                        {isSubmitting ? 'SENDING...' : 'SUBMIT RECORD / 送出資料'}
                      </button>
                    </form>

                    {submitMessage && (
                      <p style={{
                        marginTop: '0.8rem',
                        fontSize: '0.9rem',
                        textAlign: 'center',
                        fontFamily: 'var(--font-mono)',
                        color: submitMessage.startsWith('🚀') ? 'var(--neon-green)' : 'var(--neon-magenta)',
                      }}>
                        {submitMessage}
                      </p>
                    )}
                  </div>
                </div>

                <button className="btn-arcade" onClick={startGame} style={{ marginTop: '1rem' }}>
                  PLAY AGAIN / 重新開始
                </button>
              </div>
            )}

            {/* Score HUD Display overlay in canvas */}
            {gameState === 'PLAYING' && (
              <div style={{
                position: 'absolute',
                top: '15px',
                left: '20px',
                right: '20px',
                display: 'flex',
                justifyContent: 'space-between',
                fontFamily: 'var(--font-arcade)',
                fontSize: '0.85rem',
                pointerEvents: 'none',
                textShadow: '0 0 5px #000',
              }}>
                <div>
                  <span style={{ color: 'rgba(255,255,255,0.6)' }}>SCORE: </span>
                  <span className="neon-text-cyan">{score}</span>
                </div>
                <div>
                  <span style={{ color: 'rgba(255,255,255,0.6)' }}>WAVE: </span>
                  <span className="neon-text-yellow">{level}</span>
                </div>
                <div>
                  <span style={{ color: 'rgba(255,255,255,0.6)', marginRight: '5px' }}>LIVES:</span>
                  <span className="neon-text-magenta">
                    {'❤️'.repeat(lives)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Mobile touch controls panel */}
          <div className="glass-panel" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '0.8rem', alignItems: 'center' }}>
            <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.6)', fontFamily: 'var(--font-mono)', textAlign: 'center' }}>
              ⌨️ KEYBOARD CONTROLS: <strong>A / D</strong> or <strong>◀ / ▶</strong> to fly. <strong>SPACEBAR</strong> to launch steel balls!
            </div>
            
            {/* On-screen Touch Pads for Mobile Users */}
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: '1rem', marginTop: '0.3rem' }}>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  className="btn-arcade"
                  onTouchStart={() => handleMobileMove('left')}
                  onTouchEnd={() => handleMobileMove('stop')}
                  onMouseDown={() => handleMobileMove('left')}
                  onMouseUp={() => handleMobileMove('stop')}
                  style={{ width: '60px', height: '50px', fontSize: '1.2rem', padding: 0 }}
                >
                  ◀
                </button>
                <button
                  className="btn-arcade"
                  onTouchStart={() => handleMobileMove('right')}
                  onTouchEnd={() => handleMobileMove('stop')}
                  onMouseDown={() => handleMobileMove('right')}
                  onMouseUp={() => handleMobileMove('stop')}
                  style={{ width: '60px', height: '50px', fontSize: '1.2rem', padding: 0 }}
                >
                  ▶
                </button>
              </div>

              <button
                className="btn-arcade btn-arcade-magenta"
                onClick={handleMobileFire}
                style={{ flex: 1, height: '50px', fontSize: '0.85rem' }}
              >
                LAUNCH STEEL BALLS (🔮)
              </button>
            </div>
          </div>
        </div>

        {/* Right column: Glassmorphism Leaderboard */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div className="glass-panel" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
            <div style={{ borderBottom: '2px solid var(--neon-purple)', paddingBottom: '0.5rem', marginBottom: '1rem' }}>
              <h2 className="neon-text-purple font-arcade" style={{ fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                🏆 街機排行榜
              </h2>
              <span style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.4)', fontFamily: 'var(--font-mono)' }}>
                LEADERBOARD (HIGH TO LOW RANKINGS)
              </span>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', maxHeight: '520px' }}>
              {leaderboard.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem 0', color: 'rgba(255,255,255,0.4)', fontFamily: 'var(--font-mono)' }}>
                  ⏳ NO SCORES REGISTERED YET. BE THE FIRST!
                </div>
              ) : (
                <table className="leaderboard-table">
                  <thead>
                    <tr>
                      <th style={{ width: '60px' }}>Rank</th>
                      <th>Player</th>
                      <th style={{ textAlign: 'right' }}>Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaderboard.map((entry, index) => (
                      <tr key={index}>
                        <td>
                          <span className={`rank-badge ${index === 0 ? 'rank-1' : index === 1 ? 'rank-2' : index === 2 ? 'rank-3' : ''}`}>
                            {index + 1}
                          </span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 'bold' }}>{entry.name}</div>
                          <div style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.3)', marginTop: '0.2rem' }}>
                            {new Date(entry.date).toLocaleDateString()} {new Date(entry.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 'bold' }} className="neon-text-green">
                          {entry.score.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            
            <div style={{ borderTop: '1px solid rgba(157, 77, 221, 0.2)', paddingTop: '0.8rem', marginTop: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.75rem', color: 'rgba(255, 255, 255, 0.4)', fontFamily: 'var(--font-mono)' }}>
                {leaderboard.length} Record(s) loaded
              </span>
              <button
                className="btn-arcade"
                onClick={fetchLeaderboard}
                style={{ padding: '0.35rem 0.8rem', fontSize: '0.6rem' }}
              >
                🔄 Refresh Board
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
