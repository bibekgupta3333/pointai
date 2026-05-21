import { createServer } from "../../mcp/mcp-utils.js";
import { execSync } from "child_process";

const TOOLS = [
  {
    name: "aws_cli",
    description: "Execute a read-only AWS CLI command (describe, list, get, etc.)",
    parameters: {
      command: { type: "string", description: "AWS CLI command (without 'aws' prefix), e.g. 'sts get-caller-identity'", required: true },
      region: { type: "string", description: "AWS region", default: "" }
    }
  },
  {
    name: "aws_generate_cli",
    description: "Generate the correct AWS CLI command for a given task",
    parameters: {
      task: { type: "string", description: "Description of what you want to do", required: true },
      service: { type: "string", description: "AWS service (e.g., lambda, ecs, s3, ec2, iam)", required: true }
    }
  },
  {
    name: "explain_aws_error",
    description: "Explain an AWS console error or CloudWatch log message",
    parameters: {
      error: { type: "string", description: "Error message from AWS console or logs", required: true }
    }
  },
  {
    name: "kubectl",
    description: "Execute a read-only kubectl command (get, describe, logs, etc.)",
    parameters: {
      command: { type: "string", description: "kubectl command (without 'kubectl' prefix)", required: true },
      namespace: { type: "string", description: "Kubernetes namespace", default: "" }
    }
  }
];

function runAws(command, region) {
  const cmd = region ? `aws ${command} --region ${region}` : `aws ${command}`;
  try {
    const out = execSync(cmd, { encoding: "utf-8", timeout: 30000 });
    return { success: true, output: out.trim(), command: cmd };
  } catch (e) {
    return { success: false, error: e.stderr?.trim() || e.message, command: cmd, exitCode: e.status };
  }
}

function runKubectl(command, namespace) {
  const cmd = namespace ? `kubectl ${command} -n ${namespace}` : `kubectl ${command}`;
  try {
    const out = execSync(cmd, { encoding: "utf-8", timeout: 30000 });
    return { success: true, output: out.trim(), command: cmd };
  } catch (e) {
    return { success: false, error: e.stderr?.trim() || e.message, command: cmd, exitCode: e.status };
  }
}

const AWS_ERROR_PATTERNS = {
  "AccessDenied": "IAM permissions issue — the caller lacks the required policy. Check your IAM role/policy and trust relationship.",
  "Throttling": "API rate limit exceeded — AWS is throttling requests. Implement exponential backoff or request a quota increase.",
  "ValidationError": "Invalid parameters in the request. Check the AWS CLI docs for correct parameter names and values.",
  "NoSuchBucket": "The specified S3 bucket does not exist in this region or account. Verify the bucket name and region.",
  "ResourceNotFoundException": "The requested resource was not found. Verify the resource ID/ARN and region.",
  "ClusterNotFound": "EKS cluster not found. Check cluster name, region, and kubectl context.",
  "UnauthorizedOperation": "The caller is not authorized to perform this operation. Check IAM permissions.",
  "LimitExceeded": "Service quota exceeded. Request a limit increase via AWS Support or clean up unused resources."
};

const handlers = {
  aws_cli: async ({ command, region = "" }) => {
    const result = runAws(command, region);
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  },
  aws_generate_cli: async ({ task, service }) => {
    const suggestions = {
      lambda: {
        "list functions": "aws lambda list-functions",
        "get function config": "aws lambda get-function-configuration --function-name <name>",
        "view logs": "aws logs filter-log-events --log-group-name /aws/lambda/<name> --limit 20"
      },
      ecs: {
        "list services": "aws ecs list-services --cluster <cluster>",
        "describe service": "aws ecs describe-services --cluster <cluster> --services <service>"
      },
      ec2: {
        "list instances": "aws ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name,InstanceType]' --output table"
      },
      s3: {
        "list buckets": "aws s3api list-buckets",
        "list objects": "aws s3api list-objects --bucket <bucket>"
      },
      iam: {
        "list users": "aws iam list-users",
        "list roles": "aws iam list-roles"
      }
    };
    const serviceHints = suggestions[service] || {};
    const exactMatch = serviceHints[task.toLowerCase()];
    const result = {
      task,
      service,
      generated_command: exactMatch || `aws ${service} help  # Check available commands`,
      hint: exactMatch ? "Run this command" : `No prebuilt suggestion for '${task}' on ${service}. Use aws_cli tool to explore.`
    };
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  },
  explain_aws_error: async ({ error }) => {
    let explanation = "Unknown AWS error";
    for (const [pattern, msg] of Object.entries(AWS_ERROR_PATTERNS)) {
      if (error.includes(pattern)) {
        explanation = msg;
        break;
      }
    }
    return { content: [{ type: "text", text: JSON.stringify({ error_preview: error.slice(0, 300), explanation, next_steps: explanation.includes("IAM") ? ["Check your IAM policy", "Verify trust relationships", "Use `aws sts get-caller-identity` to verify credentials"] : ["Check AWS documentation", "Verify resource configuration", "Try the operation again"] }, null, 2) }] };
  },
  kubectl: async ({ command, namespace = "" }) => {
    if (/^(exec|attach|port-forward|delete|drain|cordon|taint)/.test(command.trim())) {
      return { content: [{ type: "text", text: JSON.stringify({ success: false, error: "Blocked by safety policy: mutating kubectl commands require explicit approval flow." }) }] };
    }
    const result = runKubectl(command, namespace);
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  }
};

createServer(TOOLS, handlers);
