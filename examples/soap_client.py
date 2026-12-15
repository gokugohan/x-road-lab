#!/usr/bin/env python3
"""Example X-Road SOAP consumer (Python standard library only).

Calls the SOAP service getPassportValidity of DNRN (services/dnrn-soap)
through the consumer's OWN Security Server:

    python3 soap_client.py P1000017 "Maria Exemplo da Costa" 1990-04-12

The passport number goes with the full name and date of birth of the person
who presented it: DNRN answers whether they belong together.

Configuration (environment, defaults for the workshop Docker network):
    XROAD_SECURITY_SERVER  own Security Server  http://ss-mtc:8080
                           (from the host: http://localhost:2080)
    XROAD_CLIENT           own subsystem         TEST/GOV/4321/DNTT
    XROAD_SERVICE          service and version   TEST/GOV/1234/DNRN/getPassportValidity/v2
    XROAD_USER_ID          end user, for audits  officer-17

To test the service without X-Road, send the same envelope straight to it:
    XROAD_SECURITY_SERVER=http://dnrn-soap:8080/passport python3 soap_client.py P1000017
"""
import os
import sys
import urllib.error
import urllib.request
import uuid
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape

SECURITY_SERVER = os.environ.get("XROAD_SECURITY_SERVER", "http://ss-mtc:8080")
CLIENT = os.environ.get("XROAD_CLIENT", "TEST/GOV/4321/DNTT")
SERVICE = os.environ.get("XROAD_SERVICE", "TEST/GOV/1234/DNRN/getPassportValidity/v2")
USER_ID = os.environ.get("XROAD_USER_ID", "officer-17")

SOAP_ENV = "http://schemas.xmlsoap.org/soap/envelope/"
TNS = "http://dnrn.test/passport"  # from the provider's WSDL


def client_xml(client_id):
    instance, member_class, member_code, subsystem = client_id.split("/")
    return (f'<xrd:client id:objectType="SUBSYSTEM"><id:xRoadInstance>{instance}</id:xRoadInstance>'
            f"<id:memberClass>{member_class}</id:memberClass><id:memberCode>{member_code}</id:memberCode>"
            f"<id:subsystemCode>{subsystem}</id:subsystemCode></xrd:client>")


def service_xml(service_id):
    instance, member_class, member_code, subsystem, code, version = service_id.split("/")
    return (f'<xrd:service id:objectType="SERVICE"><id:xRoadInstance>{instance}</id:xRoadInstance>'
            f"<id:memberClass>{member_class}</id:memberClass><id:memberCode>{member_code}</id:memberCode>"
            f"<id:subsystemCode>{subsystem}</id:subsystemCode><id:serviceCode>{code}</id:serviceCode>"
            f"<id:serviceVersion>{version}</id:serviceVersion></xrd:service>")


def envelope(passport_number, full_name, birth_date):
    return f"""<soapenv:Envelope xmlns:soapenv="{SOAP_ENV}"
    xmlns:xrd="http://x-road.eu/xsd/xroad.xsd" xmlns:id="http://x-road.eu/xsd/identifiers">
  <soapenv:Header>
    {client_xml(CLIENT)}
    {service_xml(SERVICE)}
    <xrd:id>{uuid.uuid4()}</xrd:id>
    <xrd:userId>{escape(USER_ID)}</xrd:userId>
    <xrd:protocolVersion>4.0</xrd:protocolVersion>
  </soapenv:Header>
  <soapenv:Body>
    <p:getPassportValidity xmlns:p="{TNS}">
      <p:passportNumber>{escape(passport_number)}</p:passportNumber>
      <p:fullName>{escape(full_name)}</p:fullName>
      <p:dateOfBirth>{escape(birth_date)}</p:dateOfBirth>
    </p:getPassportValidity>
  </soapenv:Body>
</soapenv:Envelope>"""


def main(passport_number, full_name, birth_date):
    body = envelope(passport_number, full_name, birth_date).encode("utf-8")
    request = urllib.request.Request(SECURITY_SERVER, data=body, method="POST",
                                     headers={"Content-Type": "text/xml; charset=UTF-8"})
    print(f"POST {SECURITY_SERVER}  service {SERVICE}  client {CLIENT}\n")
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            reply = response.read()
    except urllib.error.HTTPError as error:
        reply = error.read()  # a SOAP Fault comes with HTTP 500
    except urllib.error.URLError as error:
        print(f"Cannot reach {SECURITY_SERVER}: {error.reason}")
        return 2

    root = ET.fromstring(reply)
    fault = root.find(f".//{{{SOAP_ENV}}}Fault")
    if fault is not None:
        # From X-Road (faultcode Server.ServerProxy.AccessDenied, ...) or from the service.
        print(f"SOAP Fault {fault.findtext('faultcode')}: {fault.findtext('faultstring')}")
        return 1
    print("X-Road message ID:", root.findtext(".//{http://x-road.eu/xsd/xroad.xsd}id"))
    answer = root.find(f".//{{{TNS}}}getPassportValidityResponse")
    for field in answer:
        print(f"  {field.tag.split('}')[1]}: {field.text}")
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    sys.exit(main(*sys.argv[1:]))
