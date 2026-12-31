"""Files the user has open. They live only in memory: nothing is written to the disk."""
import threading
import uuid
from collections import OrderedDict

MOST_FILES = 3


class Files:
    """The last few files. A new one pushes out the oldest, because the computer has little memory."""

    def __init__(self):
        self.files, self.lock = OrderedDict(), threading.Lock()

    def add(self, file):
        name = uuid.uuid4().hex
        with self.lock:
            self.files[name] = file
            while len(self.files) > MOST_FILES:
                self.files.popitem(last=False)
        return name

    def get(self, name):
        with self.lock:
            if name in self.files:
                self.files.move_to_end(name)
            return self.files.get(name)

    def remove(self, name):
        with self.lock:
            self.files.pop(name, None)
