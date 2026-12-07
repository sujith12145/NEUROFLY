"""Export the released Flybody actor means for lightweight NumPy inference."""
import argparse
from pathlib import Path
import numpy as np
import tensorflow as tf


def convert(directory):
    reader = tf.train.load_checkpoint(str(directory/"variables/variables"))
    count = len(reader.get_variable_to_shape_map())-1
    tensors = [reader.get_tensor(f"_variables/{i}/.ATTRIBUTES/VARIABLE_VALUE") for i in range(count)]
    np.savez_compressed(directory/"numpy.npz", *tensors)


if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    convert(parser.parse_args().directory)
