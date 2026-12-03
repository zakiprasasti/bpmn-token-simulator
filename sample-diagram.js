window.SAMPLE_BPMN_XML = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"
  xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
  xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
  xmlns:di="http://www.omg.org/spec/DD/20100524/DI"
  id="Definitions_1"
  targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Process_Approval" name="Proses Persetujuan" isExecutable="true">
    <bpmn:startEvent id="StartEvent_1" name="Mulai Pengajuan">
      <bpmn:outgoing>Flow_1</bpmn:outgoing>
    </bpmn:startEvent>
    <bpmn:userTask id="Task_Review" name="Review Dokumen">
      <bpmn:incoming>Flow_1</bpmn:incoming>
      <bpmn:incoming>Flow_Revisi</bpmn:incoming>
      <bpmn:outgoing>Flow_2</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_Approval" name="Disetujui?">
      <bpmn:incoming>Flow_2</bpmn:incoming>
      <bpmn:outgoing>Flow_Yes</bpmn:outgoing>
      <bpmn:outgoing>Flow_No</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:serviceTask id="Task_Process" name="Proses Pencairan">
      <bpmn:incoming>Flow_Yes</bpmn:incoming>
      <bpmn:outgoing>Flow_3</bpmn:outgoing>
    </bpmn:serviceTask>
    <bpmn:userTask id="Task_Revision" name="Minta Revisi">
      <bpmn:incoming>Flow_No</bpmn:incoming>
      <bpmn:outgoing>Flow_Revisi</bpmn:outgoing>
      <bpmn:outgoing>Flow_Cancel</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:endEvent id="EndEvent_Success" name="Selesai">
      <bpmn:incoming>Flow_3</bpmn:incoming>
    </bpmn:endEvent>
    <bpmn:endEvent id="EndEvent_Rejected" name="Dibatalkan">
      <bpmn:incoming>Flow_Cancel</bpmn:incoming>
    </bpmn:endEvent>

    <bpmn:sequenceFlow id="Flow_1" sourceRef="StartEvent_1" targetRef="Task_Review" />
    <bpmn:sequenceFlow id="Flow_2" sourceRef="Task_Review" targetRef="Gateway_Approval" />
    <bpmn:sequenceFlow id="Flow_Yes" name="Yes" sourceRef="Gateway_Approval" targetRef="Task_Process" />
    <bpmn:sequenceFlow id="Flow_No" name="No" sourceRef="Gateway_Approval" targetRef="Task_Revision" />
    <bpmn:sequenceFlow id="Flow_3" sourceRef="Task_Process" targetRef="EndEvent_Success" />
    <bpmn:sequenceFlow id="Flow_Revisi" name="Revisi" sourceRef="Task_Revision" targetRef="Task_Review" />
    <bpmn:sequenceFlow id="Flow_Cancel" name="Batalkan" sourceRef="Task_Revision" targetRef="EndEvent_Rejected" />
  </bpmn:process>

  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Process_Approval">
      <bpmndi:BPMNShape id="StartEvent_1_di" bpmnElement="StartEvent_1">
        <dc:Bounds x="162" y="212" width="36" height="36" />
        <bpmndi:BPMNLabel><dc:Bounds x="139" y="255" width="83" height="14" /></bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_Review_di" bpmnElement="Task_Review">
        <dc:Bounds x="260" y="190" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_Approval_di" bpmnElement="Gateway_Approval" isMarkerVisible="true">
        <dc:Bounds x="435" y="205" width="50" height="50" />
        <bpmndi:BPMNLabel><dc:Bounds x="434" y="181" width="52" height="14" /></bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_Process_di" bpmnElement="Task_Process">
        <dc:Bounds x="560" y="110" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_Revision_di" bpmnElement="Task_Revision">
        <dc:Bounds x="560" y="290" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="EndEvent_Success_di" bpmnElement="EndEvent_Success">
        <dc:Bounds x="752" y="132" width="36" height="36" />
        <bpmndi:BPMNLabel><dc:Bounds x="752" y="175" width="37" height="14" /></bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="EndEvent_Rejected_di" bpmnElement="EndEvent_Rejected">
        <dc:Bounds x="752" y="312" width="36" height="36" />
        <bpmndi:BPMNLabel><dc:Bounds x="744" y="355" width="53" height="14" /></bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>

      <bpmndi:BPMNEdge id="Flow_1_di" bpmnElement="Flow_1">
        <di:waypoint x="198" y="230" />
        <di:waypoint x="260" y="230" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_2_di" bpmnElement="Flow_2">
        <di:waypoint x="370" y="230" />
        <di:waypoint x="435" y="230" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Yes_di" bpmnElement="Flow_Yes">
        <di:waypoint x="460" y="205" />
        <di:waypoint x="460" y="150" />
        <di:waypoint x="560" y="150" />
        <bpmndi:BPMNLabel><dc:Bounds x="495" y="132" width="18" height="14" /></bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_No_di" bpmnElement="Flow_No">
        <di:waypoint x="460" y="255" />
        <di:waypoint x="460" y="330" />
        <di:waypoint x="560" y="330" />
        <bpmndi:BPMNLabel><dc:Bounds x="497" y="312" width="15" height="14" /></bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_3_di" bpmnElement="Flow_3">
        <di:waypoint x="670" y="150" />
        <di:waypoint x="752" y="150" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Revisi_di" bpmnElement="Flow_Revisi">
        <di:waypoint x="615" y="370" />
        <di:waypoint x="615" y="405" />
        <di:waypoint x="315" y="405" />
        <di:waypoint x="315" y="270" />
        <bpmndi:BPMNLabel><dc:Bounds x="450" y="387" width="31" height="14" /></bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Cancel_di" bpmnElement="Flow_Cancel">
        <di:waypoint x="670" y="330" />
        <di:waypoint x="752" y="330" />
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;

window.SAMPLE_ELEMENT_CONFIGS = {
  Gateway_Approval: {
    decision: {
      enabled: true,
      prompt: 'Apakah dokumen pengajuan disetujui?',
      display: 'overlay',
      choices: [
        { label: 'Yes (Setujui)', color: 'green', targetFlowId: 'Flow_Yes' },
        { label: 'No (Tolak / Revisi)', color: 'red', targetFlowId: 'Flow_No' }
      ]
    },
    animation: {
      override: true,
      dwellMs: 250,
      effect: 'pulse',
      tokenColor: '#f59e0b'
    }
  },
  Task_Revision: {
    decision: {
      enabled: true,
      prompt: 'Apakah pemohon ingin melakukan revisi atau membatalkan?',
      display: 'modal',
      choices: [
        { label: 'Kirim Revisi', color: 'blue', targetFlowId: 'Flow_Revisi' },
        { label: 'Batalkan Pengajuan', color: 'red', targetFlowId: 'Flow_Cancel' }
      ]
    },
    animation: {
      override: false,
      dwellMs: 400,
      effect: 'pulse',
      tokenColor: '#2563eb'
    }
  }
};
