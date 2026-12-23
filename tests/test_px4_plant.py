"""SIH-only installation guards and the six independent actuator mappings."""
import hashlib
from math import hypot

import pytest

from scripts.px4 import plant


def test_hex_geometry_and_px4_mapping():
    stock = ("# Square quadrotor X PX4 numbering\nparam set-default PWM_MAIN_FUNC4 104\n"
             "param set SIH_VEHICLE_TYPE 0\n")
    rendered = plant.hex_airframe(stock)
    params = {line.split()[2]:float(line.split()[3]) for line in rendered.splitlines()
              if line.startswith("param set-default")}
    assert params["CA_ROTOR_COUNT"] == len(set(plant.HEX)) == 6
    assert sum(params[f"PWM_MAIN_FUNC{i}"] for i in range(1,7)) == sum(range(101,107))
    for i,(x,y,km) in enumerate(plant.HEX):
        assert params[f"CA_ROTOR{i}_PX"] == x
        assert params[f"CA_ROTOR{i}_PY"] == y
        assert params[f"CA_ROTOR{i}_KM"] == km
        assert hypot(x,y) == pytest.approx(.282843,abs=1e-6)
    for axis in zip(*plant.HEX):
        assert sum(axis) == pytest.approx(0)
    with pytest.raises(ValueError):
        plant.hex_airframe("not the expected SIH airframe")


def test_patched_simulator_is_idempotent_and_preserves_unexpected_edits(tmp_path,monkeypatch):
    source = tmp_path / plant.SOURCE
    source.parent.mkdir(parents=True)
    fixture = '#include "sih.hpp"\n' + plant.ANCHOR + '}\n'
    source.write_text(fixture,encoding="utf8")
    monkeypatch.setattr(plant,"V116_SHA256",hashlib.sha256(fixture.encode()).hexdigest())
    assert plant.install(tmp_path)
    assert not plant.install(tmp_path)
    body = source.read_text(encoding="utf8")
    assert body.count(plant.PLANT) == 1
    assert "CONFIG_ARCH_BOARD_PX4_SITL" in body
    modified = body + "// user edit\n"
    source.write_text(modified,encoding="utf8")
    with pytest.raises(ValueError):
        plant.install(tmp_path)
    assert source.read_text(encoding="utf8") == modified
