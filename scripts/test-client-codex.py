"""Check a real Codex CLI MCP session without starting a model turn."""
import argparse
from contextlib import closing
from http.client import HTTPConnection
import json
import os
import re
import selectors
import subprocess
import tempfile
import time

PUBLIC = 'https://polradar.fr/api/mcp'


def local_port(endpoint):
    if endpoint == PUBLIC:
        return None
    match = re.fullmatch(r'http://127\.0\.0\.1:([0-9]{1,5})/api/mcp', endpoint)
    if not match or not 1 <= int(match[1]) <= 65535:
        raise ValueError('Adresse de recette inattendue')
    return int(match[1])


def check_local_rejection(port):
    if port is None:
        return
    # An invalid request must go straight to loopback, without proxies or redirects.
    body = json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call', 'params': {
        'name': 'polradar_search', 'arguments': {'limit': 999},
    }}).encode()
    headers = {'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream',
               'MCP-Protocol-Version': '2025-11-25'}
    with closing(HTTPConnection('127.0.0.1', port, timeout=5)) as connection:
        connection.request('POST', '/api/mcp', body, headers)
        with connection.getresponse() as response:
            if response.status != 200:
                raise RuntimeError(f'Rejet local : réponse HTTP inattendue ({response.status})')
            limit = 16 * 1024
            data = response.read(limit + 1)
    if len(data) > limit:
        raise RuntimeError('Rejet local : réponse trop volumineuse')
    reply = json.loads(data)
    result = reply.get('result') if isinstance(reply, dict) and reply.get('id') == 1 else None
    if not isinstance(result, dict) or result.get('isError') is not True:
        raise RuntimeError('Le service local doit rejeter la limite de recherche invalide')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--url', default=PUBLIC, help='endpoint public ou /api/mcp sur 127.0.0.1')
    args = parser.parse_args()
    port = local_port(args.url)
    with tempfile.TemporaryDirectory(prefix='polradar-client-') as work:
        option = 'mcp_servers={ polradar_recette={url='+json.dumps(args.url)+'} }'
        client = subprocess.Popen(['codex','app-server','--listen','stdio://','-c',option,
            '-c','analytics.enabled=false','--disable','plugins','--disable','apps'],cwd=work,
            stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
        sel=selectors.DefaultSelector()
        sel.register(client.stdout,selectors.EVENT_READ)
        buf=b''
        counter=0
        def send(method,params,notify=False):
            nonlocal buf,counter
            counter+=1
            item={'method':method,'params':params}
            if not notify: item['id']=counter
            client.stdin.write((json.dumps(item)+'\n').encode());client.stdin.flush()
            if notify: return
            end=time.monotonic()+25
            while time.monotonic()<end:
                if b'\n' in buf:
                    row,buf=buf.split(b'\n',1)
                    msg=json.loads(row)
                    if msg.get('id')==counter:
                        if 'error' in msg: raise RuntimeError(f'{method} : erreur du client')
                        return msg['result']
                elif sel.select(max(0,end-time.monotonic())):
                    chunk=os.read(client.stdout.fileno(),65536)
                    if not chunk: break
                    buf+=chunk
            raise TimeoutError(method)
        try:
            send('initialize',{'clientInfo':{'name':'polradar-recette','version':'1'},'capabilities':{'experimentalApi':True}})
            send('initialized',{},True)
            for _ in range(5):
                result=send('mcpServerStatus/list',{'serverName':'polradar_recette','detail':'full'})
                server=next((s for s in result['data'] if s['name']=='polradar_recette'),{})
                if server.get('tools'): break
                time.sleep(1)
            names={tool['name'] for tool in server.get('tools',{}).values()}
            assert {'polradar_answer','polradar_search','polradar_measure','polradar_donnees'} <= names
            thread=send('thread/start',{'cwd':work,'ephemeral':True,'approvalPolicy':'never','sandbox':'read-only'})['thread']['id']
            def search(arguments):
                result=send('mcpServer/tool/call',{'threadId':thread,'server':'polradar_recette','tool':'polradar_search','arguments':arguments})
                return result.get('result',result)
            args={'query':'logement','limit':1}
            first=search(args)['structuredContent']
            assert first['donnees']['resultats'][0]['source']['url'].startswith('https://')
            second=search(dict(args,offset=1,expectedRevision=first['revisionDuSite']))['structuredContent']
            assert second['revisionDuSite']==first['revisionDuSite'] and second['donnees']['offset']==1
            check_local_rejection(port)
            negative = ' et rejet contrôlé sur le service local' if port is not None else ''
            print(f'Codex : {len(names)} outils découverts, deux pages et source officielle{negative}.')
        finally:
            sel.close()
            client.terminate()
            try: client.wait(timeout=3)
            except subprocess.TimeoutExpired: client.kill();client.wait()


if __name__=='__main__': main()
