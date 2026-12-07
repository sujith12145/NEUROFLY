"""Seeded rectangular cell mazes with real wall segments in centimetres."""
import numpy as np


def maze(seed, difficulty):
    rng=np.random.default_rng(seed)
    cols,rows=2+difficulty,2 if difficulty==1 else 3
    width=.46
    start=(0,0)
    visited={start}
    stack=[start]
    openings=set()
    while stack:
        x,y=stack[-1]
        neighbors=[(u,v) for u,v in ((x+1,y),(x-1,y),(x,y+1),(x,y-1))
                   if 0<=u<cols and 0<=v<rows and (u,v) not in visited]
        if not neighbors:
            stack.pop()
            continue
        nxt=neighbors[rng.integers(len(neighbors))]
        openings.add(tuple(sorted(((x,y),nxt))))
        visited.add(nxt)
        stack.append(nxt)
    exit_row=int(rng.integers(rows))
    if difficulty > 1:
        # Open an interior wall to give the larger layouts an alternate route.
        closed = [((x,y),neighbor) for x in range(cols) for y in range(rows)
                  for neighbor in ((x+1,y),(x,y+1))
                  if neighbor[0] < cols and neighbor[1] < rows
                  and ((x,y),neighbor) not in openings]
        openings.add(closed[rng.integers(len(closed))])
    walls=[]
    for x in range(cols):
        for y in range(rows):
            if x==0:
                walls.append((-.5*width,y*width,90))
            if y==0:
                walls.append((x*width,-.5*width,0))
            if (x,y)!=(cols-1,exit_row) and ((x,y),(x+1,y)) not in openings:
                walls.append(((x+.5)*width,y*width,90))
            if ((x,y),(x,y+1)) not in openings:
                walls.append((x*width,(y+.5)*width,0))
    goal=((cols-.5)*width, exit_row*width)
    return goal,walls
