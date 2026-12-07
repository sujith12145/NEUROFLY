from collections import deque

import pytest

from neurofly.maze import maze
from neurofly.navigation_api import update
from types import SimpleNamespace


@pytest.mark.parametrize("status", ["Arrived", "Followed", "Failed"])
def test_completion_requires_a_new_trial(status):
    lab = SimpleNamespace(status=status)
    update(lab, "pause", {})
    update(lab, "cancel", {})
    assert lab.status == status
    with pytest.raises(ValueError, match="Reset"):
        update(lab, "go", {})


@pytest.mark.parametrize("difficulty", [1, 2, 3])
def test_every_cell_reaches_the_open_exit(difficulty):
    width = .46
    for seed in range(8):
        goal, walls = maze(seed, difficulty)
        assert (goal, walls) == maze(seed, difficulty)
        # Half-cell integer coordinates avoid floating point wall comparisons.
        barriers = {(round(2*x/width), round(2*y/width), angle) for x,y,angle in walls}
        cols, rows = 2+difficulty, 2 if difficulty == 1 else 3
        queue = deque([(0,0)])
        visited = {(0,0)}
        while queue:
            x,y = queue.popleft()
            for dx,dy in ((1,0), (-1,0), (0,1), (0,-1)):
                neighbor = (x+dx, y+dy)
                wall = (2*x+dx, 2*y+dy, 90 if dx else 0)
                if (0 <= neighbor[0] < cols and 0 <= neighbor[1] < rows
                        and wall not in barriers and neighbor not in visited):
                    visited.add(neighbor)
                    queue.append(neighbor)
        assert len(visited) == cols*rows
        exits = [y for y in range(rows) if (2*cols-1, 2*y, 90) not in barriers]
        assert exits == [round(goal[1]/width)]
