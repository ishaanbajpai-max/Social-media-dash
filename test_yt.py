import urllib.request
import csv

url = "https://docs.google.com/spreadsheets/d/e/2PACX-1vTGjhKSKwnNuq5rl79bqsQGAP7hLIrKqThe9_K6n1KsFvpo7Gk5VKKyuDmHsR22HFzGv4dZtdsJ5XE9/pub?gid=1609185187&single=true&output=csv"
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
with urllib.request.urlopen(req) as response:
    lines = [line.decode('utf-8') for line in response.readlines()]
    reader = csv.reader(lines)
    for i, row in enumerate(reader):
        if i < 5:
            print(f"Row {i}: {row[:4]}")
