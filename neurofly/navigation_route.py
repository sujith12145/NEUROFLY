"""Short-lived occupancy memory for geometric vision and grid detours (cm)."""
import heapq
import math

import numpy as np

CELL = .09
LOW = np.array([-.98,-1.36])
SHAPE = (45,31)


def cell(xy):
    return tuple(np.clip(np.rint((xy-LOW)/CELL).astype(int),0,np.array(SHAPE)-1))


def route(start, goal, surfaces):
    """A* over sighted surfaces with clearance. Unknown space remains traversable."""
    occupied = np.zeros(SHAPE,dtype=bool)
    for x,y in surfaces:
        for dx in range(-2,3):
            for dy in range(-2,3):
                if dx*dx+dy*dy <= 5 and 0<=x+dx<SHAPE[0] and 0<=y+dy<SHAPE[1]:
                    occupied[x+dx,y+dy] = True
    origin, end = cell(start),cell(goal)
    occupied[origin]=False
    if occupied[end]:
        return []
    queue=[(0.,0.,origin)]
    parents={origin:None}
    costs={origin:0.}
    while queue:
        _,cost,here=heapq.heappop(queue)
        if here==end:
            path=[]
            while here!=origin:
                path.append((LOW+CELL*np.array(here)).tolist())
                here=parents[here]
            return list(reversed(path))
        if cost>costs[here]:
            continue
        x,y=here
        for dx,dy in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(1,-1),(-1,1),(-1,-1)):
            i,j=x+dx,y+dy
            if not (0<=i<SHAPE[0] and 0<=j<SHAPE[1]) or occupied[i,j]:
                continue
            if dx and dy and (occupied[x,j] or occupied[i,y]):
                continue
            candidate=cost+math.hypot(dx,dy)
            if candidate<costs.get((i,j),math.inf):
                costs[i,j],parents[i,j]=candidate,here
                heapq.heappush(queue,(candidate+math.hypot(i-end[0],j-end[1]),candidate,(i,j)))
    return []
